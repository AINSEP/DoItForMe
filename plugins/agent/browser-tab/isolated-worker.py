"""Private JSON-lines bridge. The only caller is the DIFM browser-tab plugin."""
import asyncio
import base64
import json
from pathlib import Path
import re
import signal
import sys
from urllib.parse import urlsplit

WIRE = sys.stdout
sys.stdout = sys.stderr

from browser_use import BrowserSession
from playwright.async_api import async_playwright

ROOT = Path(__file__).parent
POLICY = re.sub(r"^export ", "", (ROOT / "protocol.mjs").read_text(), flags=re.M)
DOCUMENT = "\n".join((POLICY, (ROOT / "document-policy.js").read_text(),
                      (ROOT / "isolated-document.js").read_text()))
MASK = 'input,textarea,select,option,[contenteditable],[role="textbox"],iframe,frame,object,embed,canvas,video,audio,svg'


def origin(url):
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def has_shadow(node):
    stack = [node]
    while stack:
        item = stack.pop()
        if any(root.get("shadowRootType") != "user-agent" for root in item.get("shadowRoots", [])):
            return True
        stack.extend(item.get("children", []))
    return False


class IsolatedWindow:
    def __init__(self, context, page, browser, banner):
        self.context = context
        self.page = page
        self.browser = browser
        self.banner = banner
        self.destination = None
        self.site = None

    async def guard(self, route):
        request = route.request
        if not self.site or origin(request.url) != self.site or request.method not in ("GET", "HEAD"):
            return await route.abort()
        if request.is_navigation_request() and request.url != self.destination:
            return await route.abort()
        # Playwright routes the first request in a redirect chain. Fetch without following
        # redirects so a Location header cannot silently escape this guard.
        try:
            response = await route.fetch(max_redirects=0, timeout=7000)
            if "location" in response.headers or "attachment" in response.headers.get("content-disposition", "").lower():
                return await route.abort()
            await route.fulfill(response=response)
        except Exception:
            await route.abort()

    async def evaluate(self, cdp, command, args):
        send = cdp.cdp_client.send
        frame = await send.Page.getFrameTree(session_id=cdp.session_id)
        world = await send.Page.createIsolatedWorld(
            params={"frameId": frame["frameTree"]["frame"]["id"], "worldName": "difm-document-policy"},
            session_id=cdp.session_id)
        result = await send.Runtime.evaluate(
            params={"expression": f"(() => {{ {DOCUMENT}\nreturn difmIsolatedStep({json.dumps(command)}, {json.dumps(args)}); }})()",
                    "contextId": world["executionContextId"], "returnByValue": True},
            session_id=cdp.session_id)
        if "exceptionDetails" in result:
            raise RuntimeError("The page changed. Take a fresh snapshot.")
        return result["result"]["value"]

    async def navigate(self, url):
        self.site = origin(url)
        self.destination = url
        try:
            await self.page.goto(url, wait_until="domcontentloaded", timeout=12000)
        finally:
            self.destination = None
        if origin(self.page.url) != self.site:
            return {"reason": "navigation"}
        cdp = await self.browser.get_or_create_cdp_session()
        shown = await self.evaluate(cdp, "banner", {"label": self.banner})
        return {"status": "navigated"} if shown["status"] == "ok" else {"reason": "manual_control"}

    async def capture(self, cdp, result):
        tree = await cdp.cdp_client.send.DOM.getDocument(params={"depth": -1, "pierce": True}, session_id=cdp.session_id)
        if has_shadow(tree["root"]):
            return result
        image = await self.page.screenshot(type="jpeg", quality=60, mask=[self.page.locator(MASK)], timeout=5000)
        result["screenshot"] = base64.b64encode(image).decode("ascii")
        return result

    async def run(self, command, args):
        if self.context.pages != [self.page] or self.page.is_closed():
            return {"reason": "navigation"}
        if self.page.url == "about:blank":
            return await self.navigate(args["url"]) if command == "tab.navigate" else {"status": "navigate_first"}
        if origin(self.page.url) != self.site:
            return {"reason": "navigation"}
        cdp = await self.browser.get_or_create_cdp_session()
        if command == "tab.navigate" and origin(args["url"]) != self.site:
            check = await self.evaluate(cdp, "document_stop", {})
            return check if check.get("reason") else await self.navigate(args["url"])
        result = await self.evaluate(cdp, command, args)
        if result.get("destination"):
            return await self.navigate(result["destination"])
        if command in ("tab.screenshot", "tab.snapshot") and result.get("status") == "ok":
            return await self.capture(cdp, result)
        return result


async def debug_port(profile):
    for _ in range(100):
        info = profile / "DevToolsActivePort"
        if info.exists():
            return int(info.read_text().splitlines()[0])
        await asyncio.sleep(.1)
    raise RuntimeError("Chromium debugging endpoint is unavailable.")


async def main():
    task = asyncio.current_task()
    banner = sys.argv[2]
    if sys.platform != "win32":
        asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, task.cancel)
    profile = Path(sys.argv[1])
    async with async_playwright() as playwright:
        context = await playwright.chromium.launch_persistent_context(
            str(profile), channel="chromium", headless=False, chromium_sandbox=True, accept_downloads=False,
            executable_path=playwright.chromium.executable_path,
            java_script_enabled=False, service_workers="block", viewport={"width": 1000, "height": 720},
            args=["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
                  "--disable-sync", "--disable-background-networking", "--password-store=basic",
                  "--use-mock-keychain"])
        browser = BrowserSession(cdp_url=f"http://127.0.0.1:{await debug_port(profile)}", use_cloud=False,
                                 keep_alive=True, enable_default_extensions=False, auto_download_pdfs=False,
                                 highlight_elements=False)
        try:
            await browser.start()
            page = context.pages[0]
            def close_window(_):
                print('{"event":"closed"}', file=WIRE, flush=True)

            page.once("close", close_window)
            window = IsolatedWindow(context, page, browser, banner)
            await context.route("**/*", window.guard)
            while line := await asyncio.to_thread(sys.stdin.readline):
                request = json.loads(line)
                out = {"id": request["id"]}
                try:
                    out["result"] = await window.run(request["command"], request["input"])
                except Exception:
                    out["error"] = "Isolated browsing could not complete this step. Check the separate window."
                print(json.dumps(out), file=WIRE, flush=True)
        finally:
            await browser.stop()
            await context.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except asyncio.CancelledError:
        pass

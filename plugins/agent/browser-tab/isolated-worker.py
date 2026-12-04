"""Private JSON-lines bridge. The only caller is the DIFM browser-tab plugin."""
import asyncio
import base64
import json
from pathlib import Path
import re
import signal
import sys
from urllib.parse import urljoin, urlsplit

WIRE = sys.stdout
sys.stdout = sys.stderr

from playwright.async_api import async_playwright

ROOT = Path(__file__).parent
POLICY = re.sub(r"^export ", "", (ROOT / "protocol.mjs").read_text(), flags=re.M)
DOCUMENT = "\n".join((POLICY, (ROOT / "login-document.js").read_text(), (ROOT / "document-policy.js").read_text(),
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
    def __init__(self, context, page, upstream, banner):
        self.context = context
        self.page = page
        self.cdp = None
        self.upstream = upstream
        self.banner = banner
        self.destination = None
        self.site = None
        self.login_post = None
        self.form_post = None
        self.login_used = False

    async def guard(self, route):
        request = route.request
        if not self.site or origin(request.url) != self.site:
            return await route.abort()
        approved_post = (request.method == "POST" and request.is_navigation_request() and
                         request.frame == self.page.main_frame and request.url == self.login_post)
        form_body = None
        if (self.form_post is not None and request.method == "GET" and request.is_navigation_request() and
                request.frame == self.page.main_frame and request.url == self.destination):
            form_body, self.form_post = self.form_post, None
        if approved_post:
            self.login_post = None
        elif request.method not in ("GET", "HEAD") or (request.is_navigation_request() and request.url != self.destination):
            return await route.abort()
        # The upstream context is private to this browser. Its cookie jar avoids
        # asking the intercepted renderer for cookies while navigation is paused.
        try:
            headers = {key: value for key, value in request.headers.items()
                       if key in ("accept", "content-type", "origin", "referer", "user-agent")}
            if form_body is not None:
                headers["content-type"] = "application/x-www-form-urlencoded"
            response = await self.upstream.fetch(request.url, method="POST" if form_body is not None else request.method,
                                                 headers=headers, data=request.post_data_buffer if form_body is None else form_body,
                                                 max_redirects=0, timeout=10000)
            location = response.headers.get("location")
            if (approved_post or form_body is not None) and location:
                destination = urljoin(request.url, location)
                if response.status not in (302, 303) or origin(destination) != self.site:
                    return await route.abort()
                response = await self.upstream.get(destination, max_redirects=0, timeout=7000)
            if "location" in response.headers or "attachment" in response.headers.get("content-disposition", "").lower():
                return await route.abort()
            await route.fulfill(response=response)
        except Exception:
            await route.abort()

    async def evaluate(self, command, args):
        if self.cdp is None:
            self.cdp = await self.context.new_cdp_session(self.page)
        frame = await self.cdp.send("Page.getFrameTree")
        world = await self.cdp.send("Page.createIsolatedWorld", {
            "frameId": frame["frameTree"]["frame"]["id"], "worldName": "difm-document-policy",
        })
        result = await self.cdp.send("Runtime.evaluate", {
            "expression": f"(() => {{ {DOCUMENT}\nreturn difmIsolatedStep({json.dumps(command)}, {json.dumps(args)}); }})()",
            "contextId": world["executionContextId"], "returnByValue": True,
        })
        if "exceptionDetails" in result:
            raise RuntimeError("The page changed. Take a fresh snapshot.")
        return result["result"]["value"]

    async def navigate(self, url):
        self.site = origin(url)
        self.destination = url
        try:
            response = await self.page.goto(url, wait_until="domcontentloaded", timeout=16000)
        finally:
            self.destination = None
        if origin(self.page.url) != self.site:
            return {"reason": "navigation"}
        shown = await self.evaluate("banner", {"label": self.banner})
        return {"status": "navigated", "httpStatus": response.status if response else None} if shown["status"] == "ok" else {"reason": "manual_control"}

    async def submit(self, args):
        plan = await self.evaluate("form.plan", {"ref": args["ref"]})
        if plan.get("status") != "ready" or plan != args["approved"] or origin(plan["url"]) != self.site:
            return {"status": "unavailable", "instruction": "The form changed. Take a fresh snapshot and request a new review."}
        self.form_post = plan["body"]
        try:
            response = await self.navigate(plan["url"])
        except Exception:
            return {"status": "submission_unconfirmed", "instruction": "Check the page before retrying. The site may have received the form."}
        finally:
            self.form_post = None
        if response.get("httpStatus") is None:
            return response
        status = response["httpStatus"]
        return {"status": "submitted" if status < 400 else "submission_error", "httpStatus": status,
                "instruction": "Take a fresh snapshot to read the confirmation or validation errors."}

    async def capture(self, result):
        tree = await self.cdp.send("DOM.getDocument", {"depth": -1, "pierce": True})
        if has_shadow(tree["root"]):
            return result
        image = await self.page.screenshot(type="jpeg", quality=60, mask=[self.page.locator(MASK)], timeout=5000)
        result["screenshot"] = base64.b64encode(image).decode("ascii")
        return result

    async def login(self, args):
        if args["origin"] != self.site or origin(self.page.url) != self.site:
            return {"status": "origin_mismatch"}
        sensitive_data = args.pop("sensitiveData")
        target = await self.evaluate("login.inspect", args)
        if target.get("status") != "ready":
            return target
        # Browser-use is only needed for vault-backed login. Keep it off the normal startup path.
        from browser_use.tools.registry.service import Registry
        from pydantic import BaseModel

        class Credentials(BaseModel):
            username: str
            password: str

        placeholders = Credentials(username="<secret>difm_account</secret>", password="<secret>difm_password</secret>")
        values = Registry()._replace_sensitive_data(placeholders, {self.site: sensitive_data}, self.page.url)
        if values.username != sensitive_data["difm_account"] or values.password != sensitive_data["difm_password"]:
            return {"status": "unavailable"}
        self.login_used = True
        pending_navigation = None
        self.login_post = target["action"] if args.get("submitRef") else None
        try:
            if self.login_post:
                pending_navigation = asyncio.create_task(self.page.wait_for_event("domcontentloaded", timeout=16000))
            result = await self.evaluate("login.fill", {**args, **values.model_dump(), "action": target["action"]})
            if result.get("status") == "submitted" and pending_navigation:
                try:
                    await pending_navigation
                except Exception:
                    return {"status": "filled"}
                if origin(self.page.url) == self.site:
                    await self.evaluate("banner", {"label": self.banner})
            return result
        finally:
            if pending_navigation and not pending_navigation.done():
                pending_navigation.cancel()
            self.login_post = None

    async def run(self, command, args):
        if self.context.pages != [self.page] or self.page.is_closed():
            return {"reason": "navigation"}
        if self.page.url == "about:blank":
            return await self.navigate(args["url"]) if command == "tab.navigate" else {"status": "navigate_first"}
        if origin(self.page.url) != self.site:
            return {"reason": "navigation"}
        if command == "login.fill":
            return await self.login(args)
        if command == "form.submit":
            return await self.submit(args)
        if command == "tab.navigate" and origin(args["url"]) != self.site:
            check = await self.evaluate("document_stop", {})
            if check.get("reason") in ("captcha", "two_factor"):
                return check
            return await self.navigate(args["url"])
        result = await self.evaluate(command, args)
        if result.get("destination"):
            return await self.navigate(result["destination"])
        if not self.login_used and command in ("tab.screenshot", "tab.snapshot") and result.get("status") == "ok":
            return await self.capture(result)
        return result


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
            args=["--disable-sync", "--disable-background-networking", "--disable-save-password-bubble",
                  "--password-store=basic", "--use-mock-keychain"])
        upstream = await playwright.request.new_context()
        try:
            page = context.pages[0]
            def close_window(_):
                print('{"event":"closed"}', file=WIRE, flush=True)

            page.once("close", close_window)
            window = IsolatedWindow(context, page, upstream, banner)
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
            await upstream.dispose()
            await context.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except asyncio.CancelledError:
        pass

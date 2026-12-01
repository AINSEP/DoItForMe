# Chrome tab companion handoff

Built on `cloud/browser-tab` from `9b63b76`. Live Chrome and sign-in behavior is unverified. The app exposes eight audited `tab.*` tools in interactive Codex and Claude chat. Chrome grants one top-level tab on one origin, and the app binds the grant to the first chat that uses it. The companion uses an owner-only local socket and per-share app consent. Linux and macOS registration is explicit.

## Owner hand-check in browser mode

`npm run gates` passed. The browser-mode checks below are for the owner.

Use Chrome 118 or later, a disposable Do It For Me profile, and a fixture on an HTTP(S) origin separate from the app. Open the app and the fixture in separate Chrome windows so the fixture remains the visible tab of its own window while chat runs. Start browser mode with `DIFM_USER_DATA_DIR=<absolute-disposable-directory> npm run dev`. Use the URL it prints. Select an installed Codex or Claude agent.

1. In `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and choose `apps/desktop/dist/browser-companion/chrome-extension`. Copy the extension **ID**, register it with `node apps/desktop/dist/browser-companion/chrome-native-host/install.mjs <extension-id> <absolute-disposable-directory>`, and open the toolbar popup. Check the site origin, status, and **Share this tab**. Repeat on a Chrome internal page and confirm sharing is unavailable. Request sharing on the Do It For Me app page and verify the refusal message.
2. In **Agent Plugins**, expand **Chrome Tab** and use its enable switch. With the plugin disabled, try sharing the fixture and check the popup error and lack of a page banner. Enable it and click **Share this tab**. Check **Share Chrome tab** for the origin, access explanation, **Cancel** and **Allow this tab**. Test **Cancel**, Escape, and stopping from the popup while the modal is pending. Retry and click **Allow this tab**. Check for the **AI is controlling this tab** banner, toolbar state, and **Stop**. Open the popup in a second tab and check that it identifies a different shared tab and offers **Stop**.
3. Ask for `tab.snapshot` with no fields and verify the accessible text, control refs and screenshot match the fixture. Test while the shared tab is behind another tab and check the text-only explanation. Check that input values, textareas, select values, and iframe or shadow-root contents are absent from screenshots and that the original page becomes fully visible afterward. Confirm that a second chat cannot read the first chat's share.
4. Ask to use `tab.click` with the ordinary link's **ref** and `tab.navigate` with a same-origin **url**. Check that both reuse the shared tab and that the banner returns after load. Test an old **ref**, a covered target and a target that opens another tab. Try a different-origin **url** and confirm the app proposes a handoff. Keep the fixture open in a second tab and confirm its page content and controls never appear in results.
5. Ask to stage **text** in the **Draft** field using its **ref**, then clear it with an empty string. Select **Blue** using the **Color** **ref** and exact **label**. Click the **Include notes** checkbox by **ref**. Check the displayed state and that the page's submit or change handlers never fire during staging. Try a disabled option and a generic scripted button. The button should produce a manual handoff.
6. Test `tab.scroll` with **direction** and **pixels**, including up, down, left and right on an overflowing page. Omit **pixels** once to check the default. Use `tab.wait_for` with **state** visible and **text**, then hidden and **ref**, including **timeoutMs** and a timeout. Use the table's **ref** with `tab.extract_table` and compare headers and rows to the fixture.
7. From a neutral page, independently request **Submit**, **Pay now**, **Send**, **Accept terms**, **Sign in** and **Verify you are human**. Check the proposed step in chat and corresponding paused banner. Try a second action while paused and check that no website action runs. Perform the fixture action yourself if desired, then use banner **Resume AI** or popup **Resume AI**. Test `tab.wait_for` with **state** resumed and **timeoutMs** while paused. It should finish after Resume and leave the blocked action for the user.
8. Open the fixture sign-in page yourself after the sign-in handoff. Verify a snapshot and fill remain gated. Enter disposable **Username** and **Password** values on the site, click its own **Sign in** and return to a neutral page. Click **Resume AI** and ask for a fresh snapshot in the same chat. Try an OAuth-style hop by leaving the origin during a handoff, returning to the original site, opening the toolbar popup and using **Resume AI** there. Verify no password values reach the chat, its saved results, or the tool execution audit.
9. Revoke and re-share using the banner **Stop**, popup **Stop**, tab close, plugin disable, app shutdown, and Chrome's debugger-warning **Cancel** if shown. Also navigate to another origin while active. For each, check that the banner and grant clear and subsequent tool calls require a fresh share. Where the existing desktop tool audit is available, check for tool IDs and outcomes for successful, paused, failed and cancelled calls. If the native host is unregistered or the app is closed, check the popup connection error.

## Fixture pages

Serve these as `index.html`, `next.html` and `login.html` on a local origin separate from the app. A second port on the same server address counts as a different origin. Use fake values only.

```html
<!-- index.html -->
<!doctype html>
<title>Shared tab fixture</title>
<main style="padding: 70px 20px; min-height: 170vh; min-width: 130vw">
  <h1>Shared tab fixture</h1>
  <p><a href="/next.html">Read next page</a> <a href="/login.html">Sign in</a></p>
  <form onsubmit="event.preventDefault(); outcome.textContent = 'Submitted by user'">
    <label>Draft <textarea oninput="outcome.textContent = 'Input event'"></textarea></label>
    <label>Color <select onchange="outcome.textContent = 'Change event'">
      <option>Red</option><option>Blue</option><option disabled>Gray</option>
    </select></label>
    <label><input type="checkbox">Include notes</label>
    <button type="submit">Submit</button>
  </form>
  <p>
    <button onclick="outcome.textContent = 'Paid by user'">Pay now</button>
    <button onclick="outcome.textContent = 'Sent by user'">Send</button>
    <button onclick="outcome.textContent = 'Accepted by user'">Accept terms</button>
    <button onclick="outcome.textContent = 'Challenge done'">Verify you are human</button>
    <button onclick="outcome.textContent = 'Manual control'">Custom button</button>
  </p>
  <p id="outcome">No action recorded</p>
  <button id="waitMarker" type="button" hidden>Wait marker ready</button>
  <button onclick="setTimeout(() => waitMarker.hidden = !waitMarker.hidden, 3000)">Toggle wait marker after 3 seconds</button>
  <table aria-label="Fixture totals"><tr><th>Color</th><th>Count</th></tr><tr><td>Blue</td><td>2</td></tr></table>
</main>
```

```html
<!-- next.html -->
<!doctype html>
<title>Next page</title>
<main style="padding: 70px 20px"><h1>Next page</h1><a href="/">Back to fixture</a></main>
```

```html
<!-- login.html -->
<!doctype html>
<title>Sign in</title>
<main style="padding: 70px 20px">
  <h1>Sign in</h1>
  <form onsubmit="event.preventDefault(); location.assign('/next.html')">
    <label>Username <input autocomplete="username"></label>
    <label>Password <input type="password" autocomplete="current-password"></label>
    <button>Sign in</button>
  </form>
</main>
```

The companion stages native field values without firing page input/change handlers. Pages that require those events or implement custom controls need direct human interaction. Link and URL navigation is limited to ordinary same-origin destinations. The app and extension classify known sensitive signals, and ambiguous scripted controls require manual interaction. Websites can still assign server-side effects to ordinary GET routes. Screenshot capture hides form controls and embedded or opaque content. Chrome may return text only when the shared tab is in the background or the debugger is unavailable.

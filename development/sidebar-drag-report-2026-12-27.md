# Sidebar drag label left on screen

Measured on the built web host in Chromium, with `@jini-ai/ui` 0.7.60 and `@dnd-kit/core` 6.3.1. "Gone" means no `.jini-sortable-preview` element and no `data-dragging` on the sortable.

| Case | Input | Label |
| --- | --- | --- |
| Released over another row | X server mouse | gone |
| Released outside the sidebar | X server mouse | gone |
| Released outside the window (left, and below) | X server mouse | gone |
| Another window focused mid-drag, released over the app | X server mouse | gone |
| Another window focused mid-drag and under the pointer | X server mouse | gone |
| Escape while held | X server key | gone |
| Window narrowed until the sidebar collapses, while held | X server | gone, drag cancelled |
| Another page opened while held | history back, hash change | stays while held, gone on release |
| File page opened while held (sidebar collapses) | hash change | stays while held, gone on release |
| **Release never reaches the page, pointer then moves with no button held** | DevTools protocol mouse events | **stuck** |

While a drag is held, a click on the collapse toggle does nothing, so that way of collapsing cannot happen mid-drag.

A new tab opened mid-drag also left the label stuck under the test driver, but the driver kept the old tab "visible". A real browser hides it, which cancels the drag, so that run is not evidence either way.

`development/tool-coverage/sidebar-drag.test.mjs` covers the passing cases that CI can drive. It was checked to fail when the release never arrives. The window focus cases need a second X window and are not automated.

## Stuck case: reproduction

1. Open the app at `#/home` with the sidebar expanded.
2. Over a sidebar row (for example Stickies), press the left button: `Input.dispatchMouseEvent` `mousePressed`, `button: left`, `buttons: 1`.
3. Move two rows down with `mouseMoved`, `buttons: 1`. The floating label appears and the root element captures the pointer.
4. Do not send `mouseReleased`. Send `mouseMoved` with `button: none`, `buttons: 0` over the page content.
5. The page gets `lostpointercapture` and no `pointerup` or `pointercancel`. The label follows the pointer.
6. Change to `#/calendar`, then `#/library`. The sidebar collapses to the rail and the label is still there.
7. It ends on the next press and release, on Escape, or on a window resize.

## Cause (Jini)

`RowMouseSensor` in `@jini-ai/ui/sortable` extends dnd-kit's `PointerSensor`. It takes pointer capture, but ends a drag only through the inherited events: `pointerup`, `pointercancel`, Escape, window resize and `visibilitychange`. It does not listen for `lostpointercapture` and does not check `buttons` on a move. The sensor file in 0.7.61 is identical.

For Jini: cancel the drag on `lostpointercapture` that is not part of its own release, or on a move with `buttons === 0`.

No app workaround or style was added. How a real desktop loses the release was not established: none of the real input cases above did.

The private lessons tracker is not reachable from this environment, so no row was added.

# Chrome companion

The Manifest V3 extension grants access to one tab on one HTTP(S) origin. Sharing starts from **Share this tab** in the toolbar popup and requires a separate confirmation in Do It For Me. The selected page shows **AI is controlling this tab** and **Stop**. During a handoff it shows **Resume AI** for the user. The popup can stop the share from any tab.

The build places the unpacked extension in `apps/desktop/dist/browser-companion/chrome-extension`. Load that directory in `chrome://extensions` with **Load unpacked** and use its displayed extension ID to [register the native host](../chrome-native-host/README.md).

The extension injects packaged code in Chrome's isolated world for the shared top-level document. It uses Chrome's debugger solely for a tab-targeted screenshot and detaches afterward. Access expires on Stop, tab close or replacement, app disconnect, or an active tab leaving its shared origin. A paused tab can return from manual sign-in and resume on the shared origin. Chrome may require opening the companion popup on the returned tab to renew its page permission.

For a supported website form, Do It For Me shows the destination and fields in an approval card before submitting. Sign-in, payment, verification and unsupported controls can pause the share for you to finish in Chrome.

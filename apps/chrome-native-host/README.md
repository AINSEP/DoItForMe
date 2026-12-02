# Chrome native host

The native-messaging host forwards bounded Chrome frames to the running Do It For Me instance through an owner-only Unix socket. The Chrome manifest and the native launcher both check the exact extension origin. Chrome starts the host only when a share is requested.

On Linux or macOS, start Do It For Me with the intended profile once to create its user-data directory. Load the unpacked extension and copy its ID from `chrome://extensions`. Run this from the repository root, substituting the extension ID and the app's absolute user-data directory.

```sh
node apps/desktop/dist/browser-companion/chrome-native-host/install.mjs '<extension-id>' '<absolute-user-data-directory>'
```

The optional third argument is the absolute Node or Electron executable to use for the launcher. The default is the Node executable running the installer. A packaged app includes the same installer in its `browser-companion/chrome-native-host` resources directory. Rerun registration if you change the Do It For Me profile, move the host assets, or load an extension with a new ID.

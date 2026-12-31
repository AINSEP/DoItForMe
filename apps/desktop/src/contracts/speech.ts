/**
 * The macOS speech bridge. Jini exposes it beside `window.difm`, only on the Mac desktop app.
 * `preload.cts` repeats these literals; `src/main/main.test.ts` fails if they drift.
 */
export const SPEECH_BRIDGE = { globalName: 'difmSpeech', channelNamespace: 'difm:speech' } as const;

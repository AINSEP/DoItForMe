# Document image test flake

The streamed image test on `origin/main` (`d0eab15c`) already awaited the HTML update. Tiptap schedules focus and scroll in a separate animation frame and defers editor destruction after React unmount. The test now checks the rendered image and keeps JSDOM open until the destroy event and pending focus frame have passed.

URL and local file callbacks check that their owning controls are still mounted. Hiding the image menu during a URL fetch still allows the insertion while its toolbar is mounted.

### Verification

- Original image file on `origin/main` passed 12 of 12 locally and logged a JSDOM selection geometry error from the queued focus callback. The reported CI `window is not defined` error did not recur in that baseline run.
- With both new regressions and the original editor implementation, 12 passed and 2 failed. Each late FileReader result triggered one document update after its controls unmounted.
- With the fix, the image file passed all 20 consecutive runs, with 14 passes per run and 0 failures or skips.
- `pnpm run check:quick` reported three lint violations that also occur on pristine `origin/main` sources. The quick typecheck and changed-file guards passed separately.
- The full desktop suite passed all 281 tests with 0 failures or skips.
- Full `pnpm run gates` passed with `DIFM_GUARD_BASE` set to the verified `origin/main` SHA.

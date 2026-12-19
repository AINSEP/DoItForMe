# F112b PDF layout regression

The Cloud Chromium run passed 1 layout test before the move and 2 layout tests afterward, with zero failures or skips. The two feature-owned tests retain all 10 assertion evaluations. Documents checks overflow and both page edges at 125% and 150%. Library Media checks that the open sheet leaves the viewer 640 px wide and reduces its height.

The tests live in each feature's testing layer because the React layer cannot import the browser driver or Node builtins. Each test loads only its own feature's CSS. Root `pnpm test` runs both `test:layout` scripts using the Chromium already installed by CI.

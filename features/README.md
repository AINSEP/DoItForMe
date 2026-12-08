# Features

DIFM-specific behavior such as task status, saved visualizations, and the PDF workflow. Each feature exposes a small public entry point and takes its dependencies from the outside. Vendor and driver integrations may live at named adapter edges only. No vendor code in feature rules, app startup, or deep imports into another feature.

Generate the next package with `node development/scripts/scaffold-feature.mjs <feature-name>`. The Library–Media pilot documents the shared setup, the app's single dispatcher and the staging checks. Follow the [pilot report](../development/refactor-library-media-report-2026-12-06.md) before integrating a slice.

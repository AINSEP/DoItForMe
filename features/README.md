# Features

DIFM-specific behavior such as task status, saved visualizations, and the PDF workflow. Each feature exposes a small public entry point and takes its dependencies from the outside. Vendor and driver integrations may live at named adapter edges only. No vendor code in feature rules, app startup, or deep imports into another feature.

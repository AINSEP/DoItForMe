# J9 font persistence and dialog audit

The audit started at `origin/main` commit `8c075948`. The renderer already loads the saved display settings and applies the stored font. The settings command writes the font to SQLite `app_settings`. The existing font regression passed on the base, and a throwaway on-disk profile retained Geist when the SQLite connection was closed and reopened.

The native approval sites cover Chrome toolbar sharing, runtime installation, action-mode permission, clipboard sharing and external MCP confirmation. Approvals with a run identity use that run's chat route. Requests without a run identity use the active app chat when present. A scoped action-mode or clipboard request with a chat identity and a missing approval callback fails closed. Reviewed the localized dialog adapter and the browser host dialog port, which forward or implement the dialog interface for those callers. Library file actions only call open and save pickers.

The six focused dialog regressions failed against the original call-site behavior. After the changes, all six passed alongside the font regression and a live-session check that verified a real chat card closes when the chat turn stops. The focused Node test run finished with 8 passed and 0 failed.

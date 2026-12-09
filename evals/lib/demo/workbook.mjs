// Keep the dock-side selection check in the caller. Reopen at full width for
// the separate owner export so the persisted dock cannot cover the workbook.
export async function reopenWorkbookForExport(page, reload) {
  const dock = page.locator('section.difm-chat[data-view=dock]');
  if (await dock.isVisible()) {
    await dock.getByRole('button', { name: 'Close assistant', exact: true }).click();
    await dock.waitFor({ state: 'hidden' });
  }
  await reload(page);
}

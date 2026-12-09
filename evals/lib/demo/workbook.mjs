// The turn already verified the workbook and its selection. Reloading is a
// separate owner check and can remount the lazy Office editor on either surface.
export async function reopenWorkbookForExport(page, reload) {
  const dock = page.locator('section.difm-chat[data-view=dock]');
  if (await dock.isVisible()) {
    await dock.getByRole('button', { name: 'Close assistant', exact: true }).click();
    await dock.waitFor({ state: 'hidden' });
  }
  await reload(page);
}

export async function downloadReopenedWorkbook(page) {
  const timeout = 30_000;
  const toolbar = page.locator('.difm-sheet-actions');
  const trigger = toolbar.getByRole('button', { name: 'Export workbook', exact: true });
  await trigger.click({ timeout });
  // The menu can mount before the grid is ready and update its actions in place.
  const xlsx = toolbar.getByRole('button', { name: 'Export XLSX', exact: true });
  await xlsx.waitFor({ state: 'visible', timeout });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout }),
    xlsx.click({ timeout }),
  ]);
  return download;
}

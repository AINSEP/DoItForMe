export const describeError = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Failure copy for a caught error: its own message when it has one, otherwise the catalog line. */
export const catalogViewFailure = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

export function designError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error|ZodError): /u, '') : fallback;
}

export const viewFailureCopy = {
  connectorUnavailable: 'The MCP read is unavailable. Check the connection in Integrations.',
  receiptUnknown: 'There is already an Unknown outcome for this payload.',
  chartPreview: 'Could not preview the chart.',
  chartSave: 'Could not save this chart.',
  chartOpen: 'Could not open this chart on the canvas.',
  chartCsv: 'Use CSV or tab-separated rows with the same number of columns.',
  chatOperation: 'View operation failed.',
} as const;

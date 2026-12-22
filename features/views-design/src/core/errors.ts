import { operationError } from '@difm/contracts';

export const describeError = (error: unknown, fallback: string) => operationError({ error, fallback });


export const viewFailureCopy = {
  connectorUnavailable: 'The MCP read is unavailable. Check the connection in Integrations.',
  receiptUnknown: 'There is already an Unknown outcome for this payload.',
  chartPreview: 'Could not preview the chart.',
  chartSave: 'Could not save this chart.',
  chartOpen: 'Could not open this chart on the canvas.',
  chartCsv: 'Use CSV or tab-separated rows with the same number of columns.',
  chatOperation: 'View operation failed.',
} as const;

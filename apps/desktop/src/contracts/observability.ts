export const observabilityPath = '/api/observability';
export const observabilitySelfTestPath = observabilityPath + '/system/observability/self-test';

export type ObservabilityRequest = { path: string; method: string; body?: string | undefined };
export type ObservabilityReply = { status: number; body: string };

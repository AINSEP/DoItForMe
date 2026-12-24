/** Why a protected request did not run. `declined` only ever means the person said no. */
export type ApprovalCancelReason = 'declined' | 'expired' | 'stopped' | 'browser-changed' | 'not-shown' | 'not-allowed';
export const cancelledApproval = (reason: ApprovalCancelReason) => ({ confirmed: false as const, result: { cancelled: true, reason } });

import { DEFAULT_APPROVAL_CARDS } from '@jini-ai/core/settings';

/** Tool cards cover deletion, spending, and outbound actions. Grants control access separately. */
export const extensionApprovalCards = { ...DEFAULT_APPROVAL_CARDS, access: false };

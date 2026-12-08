import type { LoginDraft } from '@difm/contracts';

export const loginSites = ({ url, extraOrigins }: Pick<LoginDraft, 'url' | 'extraOrigins'>) =>
  [new URL(url).origin, ...extraOrigins];

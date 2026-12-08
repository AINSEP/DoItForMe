export { messagingEs } from './messaging-i18n.ts';
export { createMessaging } from './messaging/service.ts';
export type { Account, ApprovalTarget, ApprovalsPort, ChannelAdapter, ChannelVault, Delivery, MessagingPorts, MessagingStore, Pairing, Peer } from './messaging/ports.ts';

export type IncomingText = {
  channel: string; text: string; signal: AbortSignal; voice?: boolean;
  reply?: (text: string) => Promise<import('@difm/contracts').PhoneDelivery>;
};

export { bindAudioOperations, validateAudioPreferences } from './audio.ts';
export { notificationBanner } from './notification-banner.ts';

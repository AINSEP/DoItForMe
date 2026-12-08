import type { DesktopNotification } from '@difm/contracts';

const nativeBody = 'Open Do It For Me for details.';

export function notificationBanner(event: DesktopNotification, t: (key: string) => string) {
  const title = t(event.title);
  const body = event.bannerBody ?? t(event.scheduleDelivery || event.target.kind === 'inbox' ? event.body.slice(0, 240) : nativeBody);
  return { title, body };
}

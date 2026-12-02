type Translate = (message: string, values?: Record<string, string>) => string;

export function confirmationTitle(title: string, t: Translate) {
  const name = /^Confirm (.+) request$/u.exec(title)?.[1];
  return name ? t('Confirm {name} request', { name: t(name) }) : t(title);
}

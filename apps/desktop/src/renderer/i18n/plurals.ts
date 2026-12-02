export type PluralMessages = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export function pluralMessage(locale: string, count: number, messages: PluralMessages) {
  return messages[new Intl.PluralRules(locale).select(count)] ?? messages.other;
}

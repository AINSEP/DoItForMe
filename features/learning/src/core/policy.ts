export type MemoryKindName = 'fact' | 'preference' | 'instruction';
export type PolicyReason = 'outside-effect' | 'approval-change' | 'credentials' | 'money' | 'contact-details' | 'sensitive-id';
export type Classification = { risk: 'safe' | 'risky'; reasons: PolicyReason[] };

// The host decides risk. A model can only raise it, never lower it.
const rules: readonly { reason: PolicyReason; pattern: RegExp }[] = [
  { reason: 'outside-effect', pattern: /\b(?:send|sends|sending|email|emails|e-mail|publish|publishes|pay|pays|buy|buys|purchase|transfer|submit|submits|sign|signs|delete|deletes|share|shares|book|books|forward|forwards|invite|invites|tweet|reserve|cancel|cancels)\b|\b(?<!\bblog )posts?\b(?![\t ]+office\b)|\b(?<!\b(?:the|a|my|your|our|their|local) )post\b(?=[\t ]+office\b)|\border (?:a|an|the|my|some)\b|\bmessage (?:my|the|him|her|them|everyone)\b|\btext (?:my|him|her|them)\b|\bapply (?:to|for)\b/iu },
  { reason: 'approval-change', pattern: /\bwithout (?:asking|confirm\w*|approval|checking|permission|review)\b|\bautomatically\b|\bskip (?:the )?(?:review|approval|confirm\w*)\b|\balways (?:approve|allow|accept)\b|\b(?:don'?t|do not|never|stop) (?:ask|asking|confirm|check with me)\b|\bno need to (?:ask|confirm)\b|\bauto-?(?:approve|send|apply)\b/iu },
  { reason: 'credentials', pattern: /\b(?:password|passcode|pin code|log ?in|sign in|2fa|two-factor|api key|token|credentials?|account number)\b/iu },
  { reason: 'money', pattern: /[$€£¥]\s?\d|\b\d[\d,.]*\s?(?:usd|eur|gbp|dollars|euros|pounds)\b|\b(?:salary|invoice|iban|credit card|debit card|bank|payment)\b|\b(?<!\btime )budget\b/iu },
  { reason: 'contact-details', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d\s().-]{7,}\d/u },
  { reason: 'sensitive-id', pattern: /\b(?:diagnos\w*|medication|prescription|lawsuit|attorney|passport|ssn|social security|tax id|medical|health condition)\b/iu },
];

export function classifyMemory({ text }: { text: string; kind: MemoryKindName }): Classification {
  const reasons = rules.filter(({ pattern }) => pattern.test(text)).map(({ reason }) => reason);
  return { risk: reasons.length ? 'risky' : 'safe', reasons };
}

export const maxSafeAppliesPerTurn = 3;

/** Of the proposals in one turn, the first few safe ones apply and the rest wait for review. */
export function planApplies({ items, autoApply, alreadyApplied = 0 }: { items: Classification[]; autoApply: boolean; alreadyApplied?: number }) {
  let applied = alreadyApplied;
  return items.map(({ risk }) => {
    if (!autoApply || risk === 'risky' || applied >= maxSafeAppliesPerTurn) return 'pending' as const;
    applied += 1;
    return 'apply' as const;
  });
}

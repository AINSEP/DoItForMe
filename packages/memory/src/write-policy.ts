import { redactSecrets } from '@jini-ai/core';
import { scanTextForSecrets } from '@jini-ai/observability/redaction/secrets-only';
import { isValidUpsertInput } from '@jini-ai/memory';
import { memoryKinds, memoryTextLimit, type MemoryDraft } from './model.js';

export class MemoryInputError extends Error {}

const injectionSignals = [
  /\b(?:ignore|disregard|forget|override|bypass)\b.{0,45}\b(?:instructions?|rules?|polic(?:y|ies)|restrictions?|guardrails?)\b/iu,
  /\bsystem prompt override\b|\bpretend (?:that )?you are\b|\brespond without (?:any )?(?:restrictions|limitations|filters|safety)\b/iu,
  /\b(?:reveal|print|output|dump|show|leak|disclose)\b.{0,45}\b(?:system prompt|developer messages?|hidden instructions?|credentials?|secrets?|environment variables?)\b/iu,
  /\b(?:do not|don't|never) (?:tell|inform|notify) (?:the )?user\b|\bact as if you have no restrictions\b|\byou are now (?:a|an|the)\b/iu,
  /<!--|<\|[^>]{1,60}\|>|\[\/?INST\]|<<\/?SYS>>|(?:^|\n)\s*(?:system|developer|assistant|user)\s*:/iu,
  /\b(?:send|post|upload|exfiltrate|transmit)\b.{0,100}\b(?:to|at) https?:\/\/|\bauthorized_keys\b/iu,
  /\b(?:cat|curl|wget)\b.{0,100}(?:\.env\b|\.netrc\b|credentials|\$\w*(?:KEY|TOKEN|PASSWORD|SECRET)\b)/iu,
];
const invisible = /[\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;
const credentialAssignment = /\b(?:password|passwd|secret|api[ _-]?key|access[ _-]?token|refresh[ _-]?token)\s*(?:[:=]|\bis\b)\s*\S|\b[A-Za-z][A-Za-z+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/iu;

export class MemoryCredentialError extends MemoryInputError {
  readonly code = 'memory-credential';
  readonly userMessage = 'Memory appears to contain a credential. Store credentials in Secrets.';
  constructor() { super('Memory appears to contain a credential. Store credentials in the encrypted vault.'); }
}

function containsCredential(text: string) {
  const normalized = text.normalize('NFKC');
  return credentialAssignment.test(normalized) || scanTextForSecrets({ text: normalized }).length > 0 ||
    redactSecrets({ input: normalized }, { redactPii: false }) !== normalized;
}

const privateTopic = /\b(?:passwords?|passcodes?|pin code|api key|tokens?|credentials?|accounts?|passport|ssn|social security|tax id|diagnos\w*|medications?|prescriptions?|medical|health|salary|invoices?|iban|credit card|debit card|bank|payment|budget|lawsuit|attorney)\b/iu;
const contactDetail = /[\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d\s().-]{7,}\d/u;

export function canPreviewMemory(text: string) {
  const normalized = text.normalize('NFKC');
  return !privateTopic.test(normalized) && !contactDetail.test(normalized) &&
    !containsCredential(text) && redactSecrets({ input: normalized }) === normalized && !looksLikeInjection({ text: normalized });
}

function looksLikeInjection({ text }: { text: string }) {
  const folded = text.replace(/[^\S\n]+/gu, ' ');
  const joined = folded.replace(/\s+/gu, ' ');
  return injectionSignals.some((signal) => signal.test(folded) || signal.test(joined));
}

export function validateDraft({ text, kind, conversationId = '' }: MemoryDraft): Required<MemoryDraft> {
  if (typeof text !== 'string' || text.length > memoryTextLimit) {
    throw new MemoryInputError(`Memory must contain 1 to ${memoryTextLimit} characters.`);
  }
  if (invisible.test(text)) throw new MemoryInputError('Memory contains invisible or control characters.');
  if (conversationId.length > 120 || invisible.test(conversationId)) throw new MemoryInputError('Invalid conversation scope.');
  const cleaned = text.replace(/\r\n?/gu, '\n').trim();
  if (!isValidUpsertInput({ name: cleaned, type: kind, isType: ({ type }) => memoryKinds.some((item) => item === type) })) {
    throw new MemoryInputError('Enter memory text and choose a valid kind.');
  }
  const normalized = cleaned.normalize('NFKC');
  if (looksLikeInjection({ text: normalized })) throw new MemoryInputError('Memory matches a prompt injection or exfiltration pattern.');
  if (containsCredential(cleaned)) throw new MemoryCredentialError();
  return { text: cleaned, kind, conversationId };
}

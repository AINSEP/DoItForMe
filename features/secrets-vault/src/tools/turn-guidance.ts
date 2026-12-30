import { credentialCardDirective } from '@difm/contracts';

const credentialGuidance = 'Whenever you need an API key, token, or OAuth client credential, or the user asks to save one, open the secure in-chat card. Never ask for or repeat a credential in chat, tool arguments, files, or logs. If a credential was removed from the message, offer the card with an empty field. A card accepts only the value the user enters into it. Use browser sign-in separately for OAuth consent. The API Keys dialog is for reviewing and managing keys.';
const credentialArguments = 'Use {"provider":"openai"} for a BYOK provider ID, {"pluginId":"web-search","target":"brave-search"} for a declared plugin credential, {"mcpId":"server-id"} for a configured external MCP server, or {"label":"My service"} for a custom key. Pass only public identifiers or a label.';
const loginGuidance = 'For website sign-in, use tab.navigate and tab.snapshot to open the requested site in an approved browser. If it returns login_required, leave guest or credential-free sign-in to the user. When the user asks to use a saved login, execute_delegated_tool using logins.list with the site origin. If no login matches, offer to open the secure password card. Get the user’s agreement before invoking logins.save, then list again. If a user asks to save a website password, use logins.save directly with the requested site. Never ask for a password in chat. Choose the username the user requested or ask when ambiguous. execute_delegated_tool using logins.fill with the login ID and the usernameRef and passwordRef from the page, plus submitRef if signing in was requested. Check the result with tab.snapshot. If a granted Cua computer.snapshot returns login_required, use the same list and save flow and pass its computer app and window along with usernameElement and passwordElement IDs to logins.fill; hand submission to the user. On any CAPTCHA or two-factor step, hand control to the user. Never guess credentials or retry against a different origin.';

export function credentialTurnGuidance(scopedMcp: boolean, browserFixture?: boolean) {
  const how = scopedMcp
    ? 'Call execute_delegated_tool with toolId secrets.requestCredential (alias credential_save) and the credential destination as input.'
    : `To open the card, output exactly one line beginning with ${credentialCardDirective.trim()} followed by a space and the credential destination JSON object.`;
  return [credentialGuidance, how, credentialArguments, browserFixture ? loginGuidance : ''].filter(Boolean).join(' ');
}

export const secretsPageTurnGuidance = 'The Secrets page shows masked summaries only. Use the secure credential card for a new or replacement credential.';

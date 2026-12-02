import type { ComputerProviderApp, ComputerElement, ComputerSnapshot } from '../../contracts/computer-use.ts';

const protectedTerms = /\b(?:submit|send|pay|purchase|checkout|buy|place (?:an? |your )?order|sign[ -]?in|log[ -]?in|sign[ -]?up|register|password|passcode|passkey|captcha|recaptcha|hcaptcha|verify (?:that )?you(?: are|'re) human|delete|erase|trash|remove permanently|system settings|system preferences|control panel|security settings|administrator|credential|terminal|command prompt|powershell|shell script)\b/iu;
const restrictedApps = /(?:systemsettings|systempreferences|applicationframehost|windows\.immersivecontrolpanel|securityhealth|control\.exe|taskmgr|regedit|keychain|credential|password|terminal|powershell|cmd\.exe|activitymonitor|scripteditor|cua.driver|do[\W_]*it[\W_]*for[\W_]*me|explorer\.exe|com\.apple\.finder)/iu;
const webApps = /(?:chrome|chromium|safari|firefox|msedge|microsoftedge|brave|opera|vivaldi|waterfox|tor.browser|arc.browser|com\.thebrowser)/iu;
const selectionRole = /^(?:ax(?:row|cell|radiobutton|tab|outlineitem)|listitem|treeitem|tabitem|radiobutton|dataitem)$/iu;
const scrollingRole = /^(?:ax(?:scrollarea|scrollbar|list|outline|table)|scrollbar|list|tree|table|datagrid)$/iu;

export const mayGrantComputerApp = ({ identity, name }: ComputerProviderApp) => !protectedTerms.test(name) && !restrictedApps.test(identity + ' ' + name);

function protectedElement(element: ComputerElement) {
  return element.protected === true ||
    protectedTerms.test([element.role, element.label, element.description].join(' ').normalize('NFKC'));
}

export function requiresComputerHandoff(snapshot: ComputerSnapshot) {
  return protectedTerms.test(snapshot.title.normalize('NFKC')) || snapshot.elements.some(protectedElement);
}

const textField = (element: ComputerElement) => element.textEntry === true;
const acceptedRoles: Record<string, (element: ComputerElement) => boolean> = {
  type: textField, key: textField, double_click: textField,
  click: (element) => textField(element) || selectionRole.test(element.role),
  scroll: (element) => scrollingRole.test(element.role),
};

export function targetElement({ snapshot, id, operation, app }: {
  snapshot: ComputerSnapshot; id: string; operation: string; app: ComputerProviderApp;
}) {
  if (requiresComputerHandoff(snapshot) || !snapshot.complete) return;
  if (webApps.test(app.identity + ' ' + app.name) || snapshot.elements.some((node) => node.web)) return;
  const element = snapshot.elements.find((node) => node.id === id);
  if (element?.enabled === true && acceptedRoles[operation]?.(element)) return element;
}

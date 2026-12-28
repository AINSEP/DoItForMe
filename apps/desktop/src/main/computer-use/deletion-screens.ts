import type { ComputerProviderApp, ComputerSnapshot } from '../../contracts/computer-use.ts';

// The owner has not ruled on dropping this safeguard, so it stays here: Jini 0.7.61 no longer
// hands over an app or a screen only because it names deleting. Clicks are still refused by Jini.
const deletion = /\b(?:delete|erase|trash|bin|remove permanently)\b/iu;
// Buttons, checkboxes and menu items named for deleting never protected the whole window.
const control = /^(?:ax(?:button|menubutton|popupbutton|disclosuretriangle|menuitem|menubaritem|checkbox|switch)|(?:split|toggle ?|push ?)?button|menu ?item(?:checkbox|radio)?|(?:check|radio) menu item|check ?box|switch)$/iu;
const names = (...parts: (string | undefined)[]) => deletion.test(parts.join(' ').normalize('NFKC'));

export const namesNoDeletion = (app: Pick<ComputerProviderApp, 'name'>) => !names(app.name);

export function protectDeletionScreen(snapshot: ComputerSnapshot): ComputerSnapshot {
  const titled = names(snapshot.title);
  return { ...snapshot, elements: snapshot.elements.map((element) =>
    titled || (!control.test(element.role) && names(element.role, element.label, element.description))
      ? { ...element, protected: true } : element) };
}


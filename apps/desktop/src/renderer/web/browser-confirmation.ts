import type { BrowserAction } from '../../contracts/web-transport.ts';
import '../components/workspace-dialog.css';
import './browser-confirmation.css';

type Question = Extract<BrowserAction, { type: 'confirm' }>;

export function showBrowserConfirmation({ id, question, answer }: { id: string; question: Question; answer: (accepted: boolean) => void }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'difm-workspace-dialog difm-browser-confirmation';
  const title = document.createElement('h2');
  title.id = 'question-' + id;
  title.textContent = question.title ?? 'Confirm request';
  dialog.setAttribute('aria-labelledby', title.id);
  const message = document.createElement('p');
  message.textContent = question.message;
  dialog.append(title, message);
  if (question.detail) {
    const detail = document.createElement('p');
    detail.textContent = question.detail;
    dialog.append(detail);
  }
  const buttons = document.createElement('form');
  buttons.method = 'dialog';
  buttons.append(confirmationButton('Cancel', 'cancel'), confirmationButton(question.accept, 'allow'));
  dialog.append(buttons);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    answer(dialog.returnValue === 'allow');
  }, { once: true });
  dialog.showModal();
  return () => dialog.close('cancel');
}

function confirmationButton(label: string, value: string) {
  const button = document.createElement('button');
  button.value = value;
  button.textContent = label;
  button.className = value === 'allow' ? 'difm-button is-primary' : 'difm-button';
  button.autofocus = value === 'cancel';
  return button;
}

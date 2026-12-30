export const credentialChanged = { message: 'The credential changed.', action: 'Reopen the latest version.' };

export class CredentialChanged extends Error {
  constructor() { super(credentialChanged.message + ' ' + credentialChanged.action); }
}

export const credentialCardClosed = { message: 'Credential card has closed.', action: 'Ask the assistant to show a new credential card.' };

export class CredentialCardClosed extends Error {
  constructor() { super(credentialCardClosed.message); }
}

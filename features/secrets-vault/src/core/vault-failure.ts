export const credentialChanged = { message: 'The credential changed.', action: 'Reopen the latest version.' };

export class CredentialChanged extends Error {
  constructor() { super(credentialChanged.message + ' ' + credentialChanged.action); }
}

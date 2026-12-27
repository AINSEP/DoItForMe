import { CommandRefusal } from '@difm/commands';

/** One card at a time in a chat. A plain `false` would tell the assistant the person declined, so say what happened. */
export const approvalWaiting = () => new CommandRefusal('BUSY',
  'Another approval is still waiting in chat, so nothing ran. Nobody declined this one. Ask again after the person answers that card.');

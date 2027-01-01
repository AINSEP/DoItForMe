import type { DatabaseSync } from 'node:sqlite';
import type { EventLog } from '@jini-ai/protocol';
import { phoneRunsChanged, type AgentSelection, type PhoneExecutionPort, type PhoneRunIngress } from '@difm/contracts';
import { bindPhoneChat, createPhoneRunStore, phoneResultLink } from '@difm/chat/adapters';
import { supportsRestrictedChat } from '../../desktop-agent-turn-policy.ts';
import { bindPhoneArtifacts } from '../../phone-artifacts.ts';
import { registerPhoneRunIpc } from '../transport/phone.ts';
import type { IpcMainInvokeEvent } from 'electron';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { ServicePorts } from '../ports.ts';
import type { DesktopLibrary } from './library-resources.ts';

export function wirePhoneRuns({ ports, db, library, history, selection, chat, assertSender, registry, navigate }: {
  ports: ServicePorts; db: DatabaseSync; library: DesktopLibrary;
  history: Promise<EventLog>; selection: { read: () => AgentSelection | null };
  chat: () => Promise<PhoneExecutionPort>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry; navigate: (href: string) => void;
}) {
  const store = createPhoneRunStore({ db, changed: () => ports.publishChange({ channel: phoneRunsChanged }) });
  const phoneArtifacts = bindPhoneArtifacts({ ...library, store });
  const link = phoneResultLink({ configured: ports.env['DIFM_PHONE_RESULT_URL'], browser: ports.browserUrl });
  const phone = bindPhoneChat({ store, selection, chat, history, artifacts: phoneArtifacts, link, supportsRestrictedChat, report: ports.diagnostics?.record });
  registerPhoneRunIpc({ registry, now: Date.now, ipcMain: ports.ipcMain, assertSender, store, incoming: phone, navigate });
  return { phone: phone satisfies PhoneRunIngress, phoneArtifacts };
}

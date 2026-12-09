import { useI18n, useT } from '@jini-ai/ui';
import { bindChatSurfaces, ChatSecretCard as SecretCard, DesktopChatSurfaces as Surfaces, type SecretCardUi } from '@difm/chat/react';
import type { ComponentProps } from 'react';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { mcpUiSandboxPath, mcpUiSandboxUrl, pieChartComponentId, secretCardSavedEvent } from '@difm/contracts';
import { bindApprovalDecision, bindSecretCardActions, invoke } from '../bridge.ts';
import { OpenChartButton } from '../components/OpenChartButton.tsx';
import { VaultSecretInput, noCaptureAttrs } from '@difm/secrets-vault/react';
import { openCardLink } from '../external-link.ts';
import { chatDeckEntry } from '../pages/slides/DeckEmbed.tsx';
import { usePageHash } from '../shared/page-hash.ts';
import { chatViewEntry } from '../views/ChatView.tsx';
import { hasBrowserBridge } from '../web/browser-bridge.ts';
import { dataViewEntry } from './chat-data-view.tsx';
import { PieChartFigure } from './chat-charts.tsx';

const secretUi: SecretCardUi = {
  useT, VaultSecretInput, noCaptureAttrs, actions: bindSecretCardActions,
  saved: () => window.dispatchEvent(new Event(secretCardSavedEvent)),
};
export function ChatSecretCard(props: Omit<ComponentProps<typeof SecretCard>, 'ui'>) {
  return <SecretCard {...props} ui={secretUi} />;
}

const bindings = bindChatSurfaces({
  useI18n, useT, usePageHash, openCardLink, ChatSecretCard,
  sandboxUrl: () => new URL(hasBrowserBridge(window) ? `http://127.0.0.1:${location.port}${mcpUiSandboxPath}` : mcpUiSandboxUrl),
  entries: [dataViewEntry, chatViewEntry, chatDeckEntry],
  renderPie: (props) => <div><PieChartFigure {...props} />
    <OpenChartButton spec={{ components: [{ id: 'root', component: pieChartComponentId, ...props }] }} /></div>,
});

export function DesktopChatSurfaces({ approvals, ...props }: Omit<ComponentProps<typeof Surfaces>, 'useI18n' | 'recordDecision' | 'recordChoice' | 'bindings'> & {
  approvals?: ChatBridge['approvals'];
}) {
  return <Surfaces {...props} useI18n={useI18n} bindings={bindings} recordDecision={bindApprovalDecision(approvals)}
    recordChoice={(input) => invoke('chat.answerChoice', input)} />;
}

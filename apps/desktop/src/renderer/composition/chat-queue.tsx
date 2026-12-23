import { useI18n, useT } from '@jini-ai/ui';
import { ChatQueueBoundary as Boundary, ChatQueueFooter as Footer, ChatRetry as Retry } from '@difm/chat/react';
import { currentAssistantContext } from '../assistant-context.ts';
import { goalFollowUp } from './goal-follow-up.ts';
import { invoke } from '../bridge.ts';

const ui = { useI18n, useT };
const readEngines = () => invoke('workspace.setup.engines', {});
export function ChatQueueBoundary(props: Omit<Parameters<typeof Boundary>[0], 'readContext'>) {
  return <Boundary {...props} readContext={currentAssistantContext} goals={goalFollowUp} />;
}
export function ChatQueueFooter(props: Omit<Parameters<typeof Footer>[0], 'ui'>) {
  return <Footer {...props} ui={ui} />;
}
export function ChatRetry(props: Omit<Parameters<typeof Retry>[0], 'ui'>) {
  return <Retry {...props} ui={{ ...ui, readEngines }} />;
}

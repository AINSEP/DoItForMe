import { openRoute } from '@difm/contracts/route-location';
import { useI18n, useT } from '@jini-ai/ui';
import { ChatPanel as Panel, type ChatPanelUi } from '@difm/chat/react';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { useMeetingReviewDraft, type MeetingReviewDraft } from './meeting.tsx';
import { invoke, readBridge } from '../bridge.ts';
import { currentAssistantContext } from '../assistant-context.ts';
import { createChatTransport } from '../chat-transport.ts';
import { AssistantHeader, ChatHistory } from '../components/AssistantHeader.tsx';
import { followExternalAnchor } from '../external-link.ts';
import { DRAWER_BELOW, useNarrowWindow } from '../hooks/use-narrow-window.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { usePageHash } from '../shared/page-hash.ts';
import { assistantId } from '../shared/ShellChrome.tsx';
import { useAgentPicker, useSessionChats, useBoundAttachmentAccess, useBoundPluginExclusions } from './chat.tsx';
import { ChatApprovalNotice } from './chat-approval.tsx';
import { ChatProgressLine } from './chat-progress.tsx';
import { ChatQueueBoundary, ChatQueueFooter, ChatRetry } from './chat-queue.tsx';
import { ChatReferencePicker } from './chat-references.tsx';
import { ChatAddFolder } from './chat-add-folder.tsx';
import { ChatSkillMark as SkillMark } from './chat-skill-feedback.tsx';
import { DesktopChatSurfaces } from './chat-surfaces.tsx';
import { ChatMemoryReceipt } from './chat-memory-receipt.tsx';
import { useChatAudio } from './chat-audio.tsx';
import { useSkillGroupDiscovery } from './skill-groups.ts';

function ChatSkillMark(props: Omit<Parameters<typeof SkillMark>[0], 'bridge'>) {
  return <SkillMark {...props} bridge={readBridge({ win: window })?.skills} />;
}
const ui: ChatPanelUi<ChatBridge, MeetingReviewDraft> = {
  useT, useI18n, IconButton, assistantId, usePageHash, useAgentPicker, useSessionChats, useChatAudio,
  forkChat: (input) => invoke('chat.fork', input),
  answerChoice: (input) => invoke('chat.answerChoice', input),
  readContext: currentAssistantContext, followAnchor: followExternalAnchor,
  openPage: (id) => { openRoute(`/${id}`); }, useNarrow: () => useNarrowWindow({ below: DRAWER_BELOW }),
  useMeetingReview: useMeetingReviewDraft, useAttachmentAccess: useBoundAttachmentAccess, useAgentPluginExclusions: useBoundPluginExclusions,
  createTransport: createChatTransport, useSkillGroupDiscovery,
  AssistantHeader, ChatHistory, ChatApprovalNotice, ChatProgressLine, ChatQueueBoundary, ChatQueueFooter,
  ChatReferencePicker, ChatAddFolder, ChatRetry, ChatSkillMark, ChatMemoryReceipt, DesktopChatSurfaces,
};

export function ChatPanel(props: Omit<Parameters<typeof Panel<ChatBridge, MeetingReviewDraft>>[0], 'ui'>) {
  return <Panel {...props} ui={ui} />;
}

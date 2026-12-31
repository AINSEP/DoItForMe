import type { ChatPaneProps } from '@jini-ai/chat/react/chat-pane';

// Review each new shared prop against the desktop host ports before adding it here.
type Reviewed =
  | 'agentControl' | 'agentHandle' | 'agentPluginsMode' | 'agents' | 'apiModeAvailable'
  | 'approvalCardsByMessageId' | 'assistantTransportOptions' | 'assistantTransportPorts' | 'attachmentAccept' | 'attachmentDescription'
  | 'byokRuntime' | 'className' | 'composerHandle' | 'composerHistoryCap' | 'composerHistoryScope'
  | 'composerHistoryStorage' | 'composerSlots' | 'conversationId' | 'conversationLoading' | 'daemonOnline'
  | 'deliverMidRunMessage' | 'deliverTypedAnswer' | 'disabled' | 'draftStorage' | 'emptyState' | 'executionMode'
  | 'footer' | 'header' | 'hydrateInitialMessages' | 'initialDraft' | 'initialMessages'
  | 'initialSelection' | 'initialWorkingDirectory' | 'isDevMode' | 'leadingAccessory' | 'messageNotices'
  | 'nativeToolPolicy' | 'omittedControls' | 'onActivityChange' | 'onByokModelChange' | 'onByokReasoningChange'
  | 'onChangeWorkingDirectory' | 'onConfigureApi' | 'onExecutionModeChange' | 'onForkFromMessage' | 'onMessagesChange' | 'onReadinessChange'
  | 'onRescanAgents' | 'onRetryToolCall' | 'onSecretRedacted' | 'onSelectionChange' | 'openingDraft'
  | 'placeholder' | 'placeholders' | 'projectFileNames' | 'queueMemory' | 'queueStorage'
  | 'redactUserText' | 'refreshSignal' | 'renderMessageActions' | 'report' | 'reporter'
  | 'resolveRetryContext' | 'runContext' | 'runtimeAccess' | 'runtimeEffortMenuFooter' | 'runtimeModelMenuFooter'
  | 'runtimePickerPlacement' | 'runtimePopoverContainer' | 'runtimeStatusPollMs' | 'scanningAgents' | 'selection' | 'sendingLabel'
  | 'showThinking' | 'showUsageLine' | 'style' | 'subscribeToSurfaces' | 'suggestions'
  | 'title' | 'toolCallDisplay' | 'transport' | 'uploadAttachments' | 'useAgentHandleHook'
  | 'useChatPaneAgentControlHook' | 'useChatPaneComposerPlaceholderHook' | 'useChatPaneControlsHeightHook' | 'useChatPaneFileDropHook' | 'useChatPaneHook'
  | 'useChatPaneNewTabLinksHook' | 'useChatPaneRuntimeInventoryHook' | 'useChatPaneSuggestionHook' | 'useChatPaneSurfaceHook' | 'useChatPaneTranscriptPropsHook'
  | 'useChatPaneTransportHook' | 'useComposerHandlePublisherHook' | 'useMissingControlWarningHook' | 'useQueuedMessagesHook' | 'useTHook'
  | 'validateAttachments' | 'variant' | 'workingDirectory' | 'workingDirectoryAccess' | 'workingDirectoryControlPlacement'
  | 'workingDirectoryIcon';

type OptionalProps = {
  [Key in keyof ChatPaneProps]-?: Record<never, never> extends Pick<ChatPaneProps, Key> ? Key : never;
}[keyof ChatPaneProps];

type AssertNever<Value extends never> = Value;
export type ChatPanePropReview = AssertNever<Exclude<OptionalProps, Reviewed> | Exclude<Reviewed, OptionalProps>>;

import { registerAgentRuntimeFixture } from '@difm/chat/testing';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';

registerAgentRuntimeFixture(createDesktopAgentRuntime);

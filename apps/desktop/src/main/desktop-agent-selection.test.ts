import { registerSelectionFixture } from '@difm/chat/testing';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';
import { openInventoryFixture } from './testing/inventory.ts';

registerSelectionFixture(openInventoryFixture, createAgentSelectionStore);

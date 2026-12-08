import { registerInventoryCacheFixture } from '@difm/chat/testing';
import { startDesktopInventory } from './desktop-inventory-cache.ts';
import { openInventoryFixture } from './testing/inventory.ts';

registerInventoryCacheFixture(openInventoryFixture, startDesktopInventory);

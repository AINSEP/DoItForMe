import { maxMcpCatalogTools } from '@difm/contracts';

export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: maxMcpCatalogTools, maxResultBytes: 16_384 };
// A draft review carries the whole body, up to 48,000 characters: as JSON that is 144 KB in Chinese or Japanese and 192 KB
// at 4 bytes a character, plus a short preview and the headers. Over the cap, the review is cut after Gmail has saved.
export const gmailResultBytes = 256 * 1024;
// A stdio launch starts a process first; `npx -y <package>` resolves or downloads it, which takes 4 s warm and longer cold.

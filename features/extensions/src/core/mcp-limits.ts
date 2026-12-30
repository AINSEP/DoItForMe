import { maxMcpCatalogTools } from '@difm/contracts';

export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: maxMcpCatalogTools, maxResultBytes: 16_384 };
// A stdio launch starts a process first; `npx -y <package>` resolves or downloads it, which takes 4 s warm and longer cold.

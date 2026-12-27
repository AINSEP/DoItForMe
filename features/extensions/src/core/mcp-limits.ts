import { maxMcpCatalogTools } from '@difm/contracts';

export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: maxMcpCatalogTools, maxResultBytes: 16_384 };
// A bundled sign-in plugin is the app's own code. A mail draft review carries the whole message, which the
// person must approve unchanged, so it may not be cut at the smaller limit.
export const managedResultBytes = 64 * 1024;
// A stdio launch starts a process first; `npx -y <package>` resolves or downloads it, which takes 4 s warm and longer cold.

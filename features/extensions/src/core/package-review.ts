import type { PackagePreview } from '@difm/contracts';

/**
 * One package file as the review modal shows it: text, or null with the reason it is not shown.
 * Kept here until `PackagePreview` in @difm/contracts carries `files` itself (requested from team-lead).
 */
export type ReviewFile = { relativePath: string; content: string | null; unavailableReason?: string };
export type ReviewedPreview = PackagePreview & { files?: readonly ReviewFile[] };

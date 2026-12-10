import type { PackagePreview, PackageReviewFile } from '@difm/contracts';

/**
 * One package file as the review modal shows it: text, or null with the reason it is not shown.
 * Kept here until `PackagePreview` in @difm/contracts carries `files` itself (requested from team-lead).
 */
// Done: PackagePreview now carries files, so these two names are aliases for the contract types.
export type ReviewFile = PackageReviewFile;
export type ReviewedPreview = PackagePreview;

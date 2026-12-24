type Words = { preview?: { title: string; confirmLabel: string } | null; copy?: { title: string } };

/**
 * The one title chat, window and phone show. A preview's title is about this very input, so it wins, unless it
 * only repeats its own button, such as "Run now": then the command's own words say more.
 */
export function approvalTitle({ preview, copy }: Words): string | undefined {
  if (preview && preview.title !== preview.confirmLabel) return preview.title;
  return copy?.title ?? preview?.title;
}

export type SaveReviewSheet = (input: {
  id: string; name: string; columns: string[]; rows: (string | number | boolean | Date | null)[][];
  tags: string[]; source: string; validate: () => void;
}) => Promise<import('@difm/contracts').LibraryItem>;

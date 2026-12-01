export function parseTracker(input: { markdown: string }): {
  ignored: number;
  rows: {
    line: number;
    trackerStatus: string;
    input: {
      typeId: string;
      title: string;
      status: string;
      fields: Record<string, string>;
      sourceUrl: string | null;
      reason?: string;
      evidence?: string;
    };
  }[];
};

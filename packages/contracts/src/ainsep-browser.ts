import { z } from 'zod';

export const ainsepStatusInput = z.strictObject({});
export const ainsepStatusOutput = z.strictObject({
  installed: z.boolean(),
  enabled: z.boolean(),
  bridgeVersion: z.number().int().nonnegative().nullable(),
  compatible: z.boolean(),
  browsers: z.array(z.enum(['chrome', 'chromium', 'chrome-for-testing', 'firefox'])).nullable(),
  installUrl: z.url({ protocol: /^https$/u }),
});

export type AinsepStatus = z.infer<typeof ainsepStatusOutput>;

/** Only supplied by the private web eval host. An empty object disables all browser integrations. */
export type EvalBrowser = { ainsep?: { origin: string; root: string } };

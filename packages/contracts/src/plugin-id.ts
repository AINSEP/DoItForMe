import { z } from 'zod';

export const pluginId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);

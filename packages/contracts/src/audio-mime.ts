import { z } from 'zod';

export const audioMime = z.enum(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/flac', 'audio/aac', 'audio/amr']);

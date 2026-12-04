import { z } from 'zod';

export const bodyText = z.object({ text: z.string().trim().min(1).max(3000) });

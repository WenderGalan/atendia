import { z } from 'zod';

export const loginInput = z.object({
  login: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

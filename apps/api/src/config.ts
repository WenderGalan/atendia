import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
import { z } from 'zod';
const webOrigins = z
  .string()
  .default('http://127.0.0.1:5173')
  .transform((value) => value.split(',').map((origin) => origin.trim()))
  .pipe(
    z
      .array(
        z
          .string()
          .url()
          .refine((origin) => new URL(origin).origin === origin, {
            message: 'Informe apenas a origem, sem caminho ou barra final',
          }),
      )
      .min(1),
  );
const schema = z.object({
  MONGO_URL: z.string().url(),
  API_PORT: z.coerce.number().default(8787),
  API_HOST: z.string().default('127.0.0.1'),
  PUBLIC_API_URL: z.string().url().or(z.literal('')).default(''),
  COOKIE_SECRET: z.string().min(32),
  WAHA_URL: z.string().url(),
  WAHA_API_KEY: z.string().min(1),
  WAHA_WEBHOOK_SECRET: z.string().min(24),
  WAHA_WEBHOOK_URL: z.string().url().optional(),
  WEB_ORIGIN: webOrigins,
  BUSINESS_TIME_ZONE: z
    .string()
    .default('America/Campo_Grande')
    .refine(
      (value) => {
        try {
          new Intl.DateTimeFormat('pt-BR', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Fuso horário inválido' },
    ),
  OPENROUTER_API_KEY: z.string().default(''),
  OPENROUTER_TEXT_MODEL: z.string().default(''),
  OPENROUTER_IMAGE_MODEL: z.string().default(''),
  OPENROUTER_TRANSCRIPTION_MODEL: z.string().default(''),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@atendia.local'),
});
export const config = schema.parse(process.env);

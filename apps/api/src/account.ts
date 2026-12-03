import { z } from 'zod';

// Limite do data URL da foto de perfil. O painel reduz a imagem antes de enviar,
// então o valor cobre com folga uma foto quadrada de 256 px em JPEG/WebP.
export const AVATAR_MAX_LENGTH = 400_000;

const avatarPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const avatarField = z
  .union([z.literal(''), z.string().max(AVATAR_MAX_LENGTH, 'Imagem muito grande')])
  .nullable()
  .transform((value) => value || '')
  .refine((value) => !value || avatarPattern.test(value), 'Envie uma imagem PNG, JPEG ou WebP');

export const profileInput = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe seu nome')
    .max(80, 'O nome pode ter no máximo 80 caracteres'),
  login: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'O usuário precisa ter pelo menos 3 caracteres')
    .max(40, 'O usuário pode ter no máximo 40 caracteres')
    .regex(/^[a-z0-9._-]+$/, 'Use apenas letras, números, ponto, hífen e sublinhado no usuário'),
  avatar: avatarField,
});

export const passwordInput = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual').max(200),
  newPassword: z
    .string()
    .min(6, 'A nova senha precisa ter pelo menos 6 caracteres')
    .max(200, 'A nova senha pode ter no máximo 200 caracteres'),
});

export type ProfileInput = z.infer<typeof profileInput>;
export type PasswordInput = z.infer<typeof passwordInput>;

export function accountPayload(user: {
  _id: unknown;
  name?: string | null;
  login?: string | null;
  avatar?: string | null;
}) {
  return {
    id: String(user._id),
    name: user.name || '',
    login: user.login || '',
    avatar: user.avatar || '',
  };
}

import type { FastifyReply, FastifyRequest } from 'fastify';
import argon2 from 'argon2';
import { User } from '../../db/models.js';
import { accountPayload } from '../../services/account.js';
import { tokenHash } from '../../utils/security.js';
import { id } from '../context.js';
import { passwordInput, profileInput } from '../schemas/account.schema.js';

export async function updateAccount(req: FastifyRequest, reply: FastifyReply) {
  const data = profileInput.parse(req.body);
  if (await User.exists({ login: data.login, _id: { $ne: id(req) } })) {
    reply.code(409);
    return { error: 'Este usuário já está em uso' };
  }
  try {
    await User.updateOne({ _id: id(req) }, { $set: data });
  } catch (error: any) {
    if (error?.code === 11000) {
      reply.code(409);
      return { error: 'Este usuário já está em uso' };
    }
    throw error;
  }
  const user = await User.findById(id(req));
  return user ? accountPayload(user) : { id: id(req), name: '', login: '', avatar: '' };
}

export async function changePassword(req: FastifyRequest, reply: FastifyReply) {
  const { currentPassword, newPassword } = passwordInput.parse(req.body);
  const user = await User.findById(id(req));
  if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
    reply.code(400);
    return { error: 'Senha atual incorreta' };
  }
  if (currentPassword === newPassword) {
    reply.code(400);
    return { error: 'A nova senha precisa ser diferente da atual' };
  }
  user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  // Mantém apenas a sessão atual: os outros dispositivos precisam entrar de novo.
  const token = req.cookies.atendia;
  user.sessionHashes = token ? [tokenHash(token)] : [];
  await user.save();
  return { ok: true };
}

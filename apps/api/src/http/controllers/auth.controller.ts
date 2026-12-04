import type { FastifyReply, FastifyRequest } from 'fastify';
import argon2 from 'argon2';
import { User } from '../../db/models.js';
import { accountPayload } from '../../services/account.js';
import { sessionToken, tokenHash } from '../../utils/security.js';
import { id } from '../context.js';
import { loginInput } from '../schemas/auth.schema.js';

export async function login(req: FastifyRequest, reply: FastifyReply) {
  const { login, password } = loginInput.parse(req.body);
  const user = await User.findOne({ login, enabled: true });
  if (!user || !(await argon2.verify(user.passwordHash, password))) {
    reply.code(401);
    return { error: 'Credenciais inválidas' };
  }
  const token = sessionToken(String(user._id));
  await User.updateOne({ _id: user._id }, { $addToSet: { sessionHashes: tokenHash(token) } });
  reply.setCookie('atendia', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.headers.origin?.startsWith('https://') || false,
    path: '/',
    maxAge: 7 * 86400,
  });
  return accountPayload(user);
}

export async function logout(req: FastifyRequest, reply: FastifyReply) {
  if (req.cookies.atendia)
    await User.updateOne(
      { _id: id(req) },
      { $pull: { sessionHashes: tokenHash(req.cookies.atendia) } },
    );
  reply.clearCookie('atendia', { path: '/' });
  return { ok: true };
}

export async function me(req: FastifyRequest) {
  const user = await User.findById(id(req));
  return user ? accountPayload(user) : { id: id(req), name: '', login: '', avatar: '' };
}

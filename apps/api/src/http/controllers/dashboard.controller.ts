import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDashboardSummary, getHomeSummary } from '../../services/dashboard.js';
import { id } from '../context.js';

export async function home(req: FastifyRequest, reply: FastifyReply) {
  reply.header('Cache-Control', 'no-store');
  return getHomeSummary(id(req));
}

export async function dashboard(req: FastifyRequest, reply: FastifyReply) {
  const query = z
    .object({
      from: z.string().optional(),
      to: z.string(),
      timeZone: z.string().max(80),
      all: z.enum(['true']).optional(),
    })
    .parse(req.query);
  const from = query.all ? new Date(0) : new Date(query.from || ''),
    to = new Date(query.to);
  if (
    !Number.isFinite(from.getTime()) ||
    !Number.isFinite(to.getTime()) ||
    to <= from ||
    (!query.all && to.getTime() - from.getTime() > 31 * 86400000) ||
    from.getTime() > Date.now() + 86400000
  ) {
    reply.code(400);
    return { error: 'Período inválido' };
  }
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: query.timeZone });
  } catch {
    reply.code(400);
    return { error: 'Fuso horário inválido' };
  }
  reply.header('Cache-Control', 'no-store');
  return getDashboardSummary(id(req), from, to, query.timeZone, query.all ? 'month' : 'day');
}

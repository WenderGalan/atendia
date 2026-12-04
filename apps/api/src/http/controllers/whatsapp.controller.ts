import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WhatsappSession, userSession } from '../../db/models.js';
import { waha } from '../../integrations/waha.js';
import { emit } from '../../services/engine.js';
import { id } from '../context.js';

export async function getWhatsappSession(req: FastifyRequest) {
  const s = await userSession(id(req));
  try {
    const state: any = await waha.getSession(s.wahaSessionName);
    const status = String(state.status || 'UNKNOWN');
    const lastConnectedAt = status === 'WORKING' ? new Date() : s.lastConnectedAt;
    await WhatsappSession.updateOne(
      { _id: s._id },
      {
        $set: {
          status,
          connectedNumber: state.me?.id || null,
          lastConnectedAt,
        },
      },
    );
    return {
      status,
      connectedNumber: state.me?.id || null,
      reason: state.data?.reason || null,
      lastConnectedAt,
    };
  } catch (error) {
    if (String(error).includes('WAHA 404'))
      return {
        status: 'STOPPED',
        connectedNumber: null,
        reason: null,
        lastConnectedAt: s.lastConnectedAt || null,
      };
    throw error;
  }
}

export async function connectWhatsapp(req: FastifyRequest) {
  const s = await userSession(id(req));
  let state: any;
  try {
    state = await waha.getSession(s.wahaSessionName);
  } catch (error) {
    if (!String(error).includes('WAHA 404')) throw error;
    state = await waha.createSession(s.wahaSessionName);
  }
  const status = String(state.status || 'STOPPED');
  if (status === 'STOPPED') await waha.start(s.wahaSessionName);
  else if (status === 'FAILED') await waha.restart(s.wahaSessionName);
  return { status: status === 'STOPPED' || status === 'FAILED' ? 'STARTING' : status };
}

export async function disconnectWhatsapp(req: FastifyRequest) {
  const s = await userSession(id(req));
  try {
    await waha.logout(s.wahaSessionName);
    await waha.stop(s.wahaSessionName);
  } catch (error) {
    if (!String(error).includes('WAHA 404')) throw error;
  }
  s.status = 'STOPPED';
  s.connectedNumber = undefined;
  await s.save();
  emit(id(req), 'session.status', { status: 'STOPPED' });
  return { ok: true };
}

export async function requestWhatsappCode(req: FastifyRequest, reply: FastifyReply) {
  const { phoneNumber } = z
    .object({
      phoneNumber: z
        .string()
        .regex(/^\d{10,15}$/, 'Informe o número com DDI e DDD, somente dígitos'),
    })
    .parse(req.body);
  const s = await userSession(id(req));
  const state: any = await waha.getSession(s.wahaSessionName);
  if (state.status !== 'SCAN_QR_CODE') {
    reply.code(409);
    return { error: 'Aguarde a sessão ficar pronta para conectar por código.' };
  }
  try {
    return await waha.requestCode(s.wahaSessionName, phoneNumber);
  } catch (error) {
    if (/WAHA (409|422|425)/.test(String(error))) {
      reply.code(409);
      return { error: 'O código não está disponível agora. Tente novamente ou use o QR Code.' };
    }
    throw error;
  }
}

export async function getWhatsappQr(req: FastifyRequest, reply: FastifyReply) {
  const s = await userSession(id(req));
  const state: any = await waha.getSession(s.wahaSessionName);
  if (state.status !== 'SCAN_QR_CODE') {
    reply.code(202);
    reply.header('Cache-Control', 'no-store');
    return { status: state.status || 'STARTING', message: 'QR ainda não disponível' };
  }
  let png: Buffer;
  try {
    png = (await waha.qr(s.wahaSessionName)) as Buffer;
  } catch (error) {
    if (!/WAHA (404|409|425)/.test(String(error))) throw error;
    reply.code(202);
    reply.header('Cache-Control', 'no-store');
    return { status: 'SCAN_QR_CODE', message: 'QR ainda não disponível' };
  }
  reply.type('image/png');
  reply.header('Cache-Control', 'no-store');
  return png;
}

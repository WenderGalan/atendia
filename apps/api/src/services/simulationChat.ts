import { randomUUID } from 'node:crypto';
import { Simulation } from '../db/models.js';
import { emit } from './engine.js';

const SIMULATION_CHAT_ID = '__simulation__';
const now = () => Math.floor(Date.now() / 1000);

function pushNotice(simulation: any, body: string, action: string, reason = '') {
  if (!body.trim()) return false;
  simulation.messages.push({
    id: randomUUID(),
    body,
    fromMe: false,
    timestamp: now(),
    action,
    reason,
  });
  simulation.messages = simulation.messages.slice(-200);
  return true;
}

/**
 * Espelha no chat da simulação o aviso que o cliente receberia ao confirmar ou
 * cancelar um pedido de teste. Nada é enviado ao WhatsApp. Como no fluxo real,
 * a simulação volta para a IA quando estava aguardando atendente e mantém o
 * atendimento humano quando alguém já assumiu.
 */
export async function finishSimulationOrderReview(
  userId: string,
  notice: { body: string; action: 'order-confirmed' | 'order-canceled' } | null,
  options: { allowAi?: boolean } = {},
) {
  const simulation = await Simulation.findOne({ userId });
  if (!simulation) return false;
  const sent =
    !!notice &&
    (options.allowAi || simulation.state !== 'AI') &&
    pushNotice(simulation, notice.body, notice.action, 'Pedido de simulação revisado');
  const resumed = simulation.state === 'WAITING_HUMAN';
  if (resumed) simulation.state = 'AI';
  if (sent || resumed) {
    await simulation.save();
    emit(userId, 'simulation.updated', { chatId: SIMULATION_CHAT_ID });
  }
  return sent;
}

/** Mostra na conversa de simulação a confirmação de um pagamento de teste. */
export async function finishSimulationPaymentConfirmation(userId: string, body: string) {
  const simulation = await Simulation.findOne({ userId });
  if (!simulation) return false;
  const sent = pushNotice(
    simulation,
    body,
    'payment-confirmed',
    'Pagamento de simulação confirmado',
  );
  if (sent) {
    await simulation.save();
    emit(userId, 'simulation.updated', { chatId: SIMULATION_CHAT_ID });
  }
  return sent;
}

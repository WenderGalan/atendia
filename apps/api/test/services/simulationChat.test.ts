import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({ Simulation: { findOne: vi.fn() } }));
vi.mock('../../src/services/engine.js', () => ({ emit: vi.fn() }));

import { Simulation } from '../../src/db/models.js';
import { emit } from '../../src/services/engine.js';
import {
  finishSimulationOrderReview,
  finishSimulationPaymentConfirmation,
} from '../../src/services/simulationChat.js';

const now = () => Math.floor(Date.now() / 1000);

function simulationDoc(state: string) {
  return { state, messages: [] as any[], save: vi.fn().mockResolvedValue(undefined) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('avisos de pedido na simulação', () => {
  it('mostra a confirmação de pagamento mesmo quando a simulação está com a IA', async () => {
    const simulation = simulationDoc('AI');
    vi.mocked(Simulation.findOne).mockResolvedValue(simulation as any);
    const sent = await finishSimulationPaymentConfirmation('user-1', 'Pagamento confirmado!');
    expect(sent).toBe(true);
    expect(simulation.messages[0]).toMatchObject({
      body: 'Pagamento confirmado!',
      action: 'payment-confirmed',
      reason: 'Pagamento de simulação confirmado',
    });
  });

  it('exibe o aviso e devolve a simulação para a IA', async () => {
    const simulation = simulationDoc('WAITING_HUMAN');
    vi.mocked(Simulation.findOne).mockResolvedValue(simulation as any);

    const sent = await finishSimulationOrderReview('user-1', {
      action: 'order-confirmed',
      body: 'Pedido confirmado!',
    });

    expect(sent).toBe(true);
    expect(simulation.state).toBe('AI');
    expect(simulation.messages).toHaveLength(1);
    expect(simulation.messages[0]).toMatchObject({
      body: 'Pedido confirmado!',
      action: 'order-confirmed',
      fromMe: false,
      reason: 'Pedido de simulação revisado',
    });
    expect(simulation.messages[0].timestamp).toBeGreaterThanOrEqual(now() - 1);
    expect(simulation.save).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith('user-1', 'simulation.updated', {
      chatId: '__simulation__',
    });
  });

  it('mantém o atendimento humano já assumido', async () => {
    const simulation = simulationDoc('HUMAN');
    vi.mocked(Simulation.findOne).mockResolvedValue(simulation as any);

    const sent = await finishSimulationOrderReview('user-1', {
      action: 'order-canceled',
      body: 'Pedido cancelado.',
    });

    expect(sent).toBe(true);
    expect(simulation.state).toBe('HUMAN');
    expect(simulation.messages[0]).toMatchObject({ action: 'order-canceled' });
  });

  it('não exibe aviso quando a simulação está com a IA ativa', async () => {
    const simulation = simulationDoc('AI');
    vi.mocked(Simulation.findOne).mockResolvedValue(simulation as any);

    const sent = await finishSimulationOrderReview('user-1', {
      action: 'order-confirmed',
      body: 'Pedido confirmado!',
    });

    expect(sent).toBe(false);
    expect(simulation.messages).toHaveLength(0);
    expect(simulation.save).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('devolve a simulação para a IA mesmo sem enviar aviso', async () => {
    const simulation = simulationDoc('WAITING_HUMAN');
    vi.mocked(Simulation.findOne).mockResolvedValue(simulation as any);

    const sent = await finishSimulationOrderReview('user-1', null);

    expect(sent).toBe(false);
    expect(simulation.state).toBe('AI');
    expect(simulation.messages).toHaveLength(0);
    expect(simulation.save).toHaveBeenCalledOnce();
  });

  it('ignora quando não existe simulação para a conta', async () => {
    vi.mocked(Simulation.findOne).mockResolvedValue(null);

    const sent = await finishSimulationOrderReview('user-1', {
      action: 'order-confirmed',
      body: 'Pedido confirmado!',
    });

    expect(sent).toBe(false);
    expect(emit).not.toHaveBeenCalled();
  });
});

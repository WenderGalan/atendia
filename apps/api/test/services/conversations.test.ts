import { describe, expect, it } from 'vitest';
import { missingStateChats } from '../../src/services/conversations.js';

describe('conversas pendentes fora do overview do WAHA', () => {
  it('inclui o atendimento salvo no Mongo que não veio do WAHA', () => {
    const items = missingStateChats(
      [
        {
          chatId: '5511999999999@lid',
          state: 'WAITING_HUMAN',
          contactName: 'Cliente',
          handoffReason: 'Cliente pediu atendente',
          updatedAt: new Date('2026-12-04T12:00:00.000Z'),
        },
      ],
      ['5511888888888@c.us'],
      new Map([['5511999999999@lid', { number: 1042 }]]),
    );
    expect(items).toEqual([
      {
        chatId: '5511999999999@lid',
        id: '5511999999999@lid',
        name: 'Cliente',
        pushname: '',
        picture: null,
        lastMessage: { body: 'Aguardando atendimento', timestamp: 1796385600 },
        conversation: {
          state: 'WAITING_HUMAN',
          handoffReason: 'Cliente pediu atendente',
          order: { number: 1042 },
        },
      },
    ]);
  });

  it('não duplica um chat já retornado pelo WAHA', () => {
    const items = missingStateChats(
      [{ chatId: '5511999999999@c.us', state: 'HUMAN', assignedTo: 'account' }],
      ['5511999999999@c.us'],
      new Map(),
    );
    expect(items).toEqual([]);
  });

  it('descreve atendimento assumido e tolera estado sem data', () => {
    const items = missingStateChats(
      [{ chatId: '5511999999999@c.us', state: 'HUMAN', assignedTo: 'account' }],
      [],
      new Map(),
    );
    expect(items[0]).toMatchObject({
      lastMessage: null,
      conversation: { state: 'HUMAN', assignedTo: 'account', order: null },
    });
  });
});

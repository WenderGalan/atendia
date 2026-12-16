import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  Settings: { find: vi.fn() },
  Conversation: {
    updateMany: vi.fn(),
    find: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  },
}));
vi.mock('../../src/services/notifications.js', () => ({
  createNotification: vi.fn(),
  sendNotificationToUser: vi.fn(),
}));

import { Conversation, Settings } from '../../src/db/models.js';
import { createNotification, sendNotificationToUser } from '../../src/services/notifications.js';
import {
  clearAttendantWait,
  isWaitingAlertDue,
  normalizeWaitingAlertMinutes,
  scanWaitingAlerts,
  waitingAlertEnabled,
  waitingAlertNotification,
} from '../../src/services/waitingAlerts.js';

const findSettings = vi.mocked(Settings.find);
const updateWaiting = vi.mocked(Conversation.updateMany);
const findConversations = vi.mocked(Conversation.find);
const claimConversation = vi.mocked(Conversation.findOneAndUpdate);
const updateConversation = vi.mocked(Conversation.updateOne);
const createNotificationMock = vi.mocked(createNotification);
const sendNotification = vi.mocked(sendNotificationToUser);

const now = new Date('2026-12-16T12:30:00.000Z');
const waitingSince = new Date(now.getTime() - 16 * 60_000);
const candidate = {
  _id: 'conversation-1',
  chatId: '556799999999@c.us',
  state: 'WAITING_HUMAN',
  contactName: 'Ana Souza',
  attendantWaitingSince: waitingSince,
};
const claimed = { ...candidate, attendantAlertedAt: now };

function mockAccounts(account: Record<string, unknown>) {
  findSettings.mockReturnValue({
    select: () => ({ lean: async () => [account] }),
  } as any);
}
function mockCandidates(rows: unknown[]) {
  findConversations.mockReturnValue({
    select: () => ({ lean: async () => rows }),
  } as any);
}
function mockClaim(value: unknown) {
  claimConversation.mockReturnValue({
    lean: async () => value,
  } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  updateWaiting.mockResolvedValue({} as any);
  updateConversation.mockResolvedValue({} as any);
  sendNotification.mockResolvedValue({
    sent: 0,
    failed: 0,
    removed: 0,
    total: 0,
    skipped: false,
    errors: [],
  });
  mockAccounts({
    userId: 'account-1',
    waitingAlertEnabled: true,
    waitingAlertMinutes: 15,
  });
  mockCandidates([candidate]);
  mockClaim(claimed);
  createNotificationMock.mockResolvedValue({ _id: 'notification-1' } as any);
});

describe('aviso de espera por atendimento humano', () => {
  it('normaliza limites inválidos e considera o aviso habilitado por padrão', () => {
    expect(normalizeWaitingAlertMinutes(undefined)).toBe(15);
    expect(normalizeWaitingAlertMinutes(0)).toBe(15);
    expect(normalizeWaitingAlertMinutes(1441)).toBe(15);
    expect(normalizeWaitingAlertMinutes(30)).toBe(30);
    expect(waitingAlertEnabled(undefined)).toBe(true);
    expect(waitingAlertEnabled(false)).toBe(false);
  });

  it('só vence para conversa em atendimento humano, dentro do limite e sem aviso', () => {
    const base = {
      state: 'WAITING_HUMAN',
      waitingSince,
      alertedAt: null,
      minutes: 15,
      now,
    };
    expect(isWaitingAlertDue(base)).toBe(true);
    expect(isWaitingAlertDue({ ...base, state: 'HUMAN' })).toBe(true);
    expect(isWaitingAlertDue({ ...base, state: 'AI' })).toBe(false);
    expect(isWaitingAlertDue({ ...base, alertedAt: now })).toBe(false);
    expect(isWaitingAlertDue({ ...base, minutes: 20 })).toBe(false);
    expect(isWaitingAlertDue({ ...base, waitingSince: null })).toBe(false);
  });

  it('monta a notificação com estado, contato, duração e link para a conversa', () => {
    const first = waitingAlertNotification(candidate, now);
    expect(first.title).toBe('Cliente aguardando atendimento');
    expect(first.body).toBe('Cliente Ana Souza aguarda um atendente há 16 min.');
    expect(first.chatId).toBe(candidate.chatId);
    expect(first.url).toBe('/?chat=556799999999%40c.us#inbox');
    expect(first.tag).toBe(`waiting-${candidate.chatId}-${waitingSince.getTime()}`);

    const human = waitingAlertNotification(
      {
        ...candidate,
        state: 'HUMAN',
        contactName: '',
        attendantWaitingSince: new Date(now.getTime() - 90 * 60_000),
      },
      now,
    );
    expect(human.body).toBe('Cliente 556799999999 aguarda resposta da equipe há 1 h 30 min.');
  });

  it('avisa uma vez e entrega pela central antes do push', async () => {
    const emit = vi.fn();
    const created = await scanWaitingAlerts({ emit, now });
    expect(created).toBe(1);
    expect(createNotificationMock).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ title: 'Cliente aguardando atendimento' }),
      'waiting',
    );
    expect(emit).toHaveBeenCalledWith(
      'account-1',
      'notification.created',
      expect.objectContaining({ _id: 'notification-1' }),
    );
    expect(sendNotification).toHaveBeenCalled();
    expect(claimConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        attendantWaitingSince: waitingSince,
        attendantAlertedAt: null,
      }),
      { $set: { attendantAlertedAt: now } },
      { new: true },
    );
  });

  it('não duplica o aviso quando outra execução já reivindicou a conversa', async () => {
    mockClaim(null);
    const created = await scanWaitingAlerts({ emit: vi.fn(), now });
    expect(created).toBe(0);
    expect(createNotificationMock).not.toHaveBeenCalled();
  });

  it('libera a reivindicação para tentar de novo se não conseguir registrar a notificação', async () => {
    createNotificationMock.mockRejectedValue(new Error('falha'));
    const reportError = vi.fn();
    const created = await scanWaitingAlerts({ emit: vi.fn(), now, reportError });
    expect(created).toBe(0);
    expect(updateConversation).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'conversation-1', attendantWaitingSince: waitingSince }),
      { $unset: { attendantAlertedAt: 1 } },
    );
    expect(reportError).toHaveBeenCalled();
  });

  it('não busca avisos quando a conta desligou a configuração', async () => {
    mockAccounts({ userId: 'account-1', waitingAlertEnabled: false });
    const created = await scanWaitingAlerts({ emit: vi.fn(), now });
    expect(created).toBe(0);
    expect(findConversations).not.toHaveBeenCalled();
  });

  it('adota apenas esperas legadas sem registro e preserva a resposta já dada', async () => {
    await scanWaitingAlerts({ emit: vi.fn(), now });
    expect(updateWaiting).toHaveBeenCalledWith(
      expect.objectContaining({
        state: 'WAITING_HUMAN',
        attendantWaitingSince: { $exists: false },
      }),
      { $set: { attendantWaitingSince: now } },
    );

    const repliedAt = new Date(now.getTime() + 60_000);
    await clearAttendantWait('account-1', candidate.chatId, repliedAt);
    expect(updateConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        state: { $in: ['WAITING_HUMAN', 'HUMAN'] },
        $or: [{ attendantWaitingSince: null }, { attendantWaitingSince: { $lte: repliedAt } }],
      }),
      { $set: { attendantWaitingSince: null, attendantAlertedAt: null } },
    );
  });
});

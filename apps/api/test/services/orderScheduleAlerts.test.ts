import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    BUSINESS_TIME_ZONE: 'America/Campo_Grande',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    VAPID_SUBJECT: 'mailto:test@atendia.local',
  },
}));
vi.mock('../../src/db/models.js', () => ({
  Settings: { find: vi.fn() },
  Order: { find: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  PushSubscription: { find: vi.fn(), deleteOne: vi.fn() },
  UserNotification: { create: vi.fn() },
}));
vi.mock('../../src/services/notifications.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/notifications.js')>();
  return {
    ...actual,
    createNotification: vi.fn(),
    sendNotificationToUser: vi.fn(),
  };
});

import { Order, Settings } from '../../src/db/models.js';
import { createNotification, sendNotificationToUser } from '../../src/services/notifications.js';
import {
  isOrderScheduledAlertDue,
  normalizeOrderScheduledNotifyMinutes,
  orderScheduledNotification,
  scanOrderScheduledAlerts,
} from '../../src/services/orderScheduleAlerts.js';

const findSettings = vi.mocked(Settings.find);
const findOrders = vi.mocked(Order.find);
const claimOrder = vi.mocked(Order.findOneAndUpdate);
const updateOrder = vi.mocked(Order.updateOne);
const createNotificationMock = vi.mocked(createNotification);
const sendNotificationMock = vi.mocked(sendNotificationToUser);

const now = new Date('2026-12-17T20:00:00.000Z');
const scheduledFor = new Date(now.getTime() + 30 * 60_000);
const candidate = {
  _id: 'order-1',
  chatId: '556799999999@c.us',
  contactName: 'Patrícia Nunes',
  number: 105,
  scheduleText: 'amanhã às 18h',
  status: 'CONFIRMED',
  origin: 'whatsapp',
  scheduledFor,
};
const claimed = { ...candidate, scheduledAlertedFor: scheduledFor };

function mockAccounts(accounts: Record<string, unknown>[]) {
  findSettings.mockReturnValue({
    select: () => ({ lean: async () => accounts }),
  } as any);
}
function mockOrders(rows: unknown[]) {
  findOrders.mockReturnValue({
    select: () => ({ lean: async () => rows }),
  } as any);
}
function mockClaim(value: unknown) {
  claimOrder.mockReturnValue({ lean: async () => value } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  updateOrder.mockResolvedValue({} as any);
  sendNotificationMock.mockResolvedValue({
    sent: 0,
    failed: 0,
    removed: 0,
    total: 0,
    skipped: false,
    errors: [],
  });
  mockAccounts([
    {
      userId: 'account-1',
      orderScheduledNotifyEnabled: true,
      orderScheduledNotifyMinutes: 60,
    },
  ]);
  mockOrders([candidate]);
  mockClaim(claimed);
  createNotificationMock.mockResolvedValue({ _id: 'notification-1' } as any);
});

describe('aviso de pedido programado', () => {
  it('normaliza os minutos antes com padrão de 60 minutos', () => {
    expect(normalizeOrderScheduledNotifyMinutes(undefined)).toBe(60);
    expect(normalizeOrderScheduledNotifyMinutes(0)).toBe(60);
    expect(normalizeOrderScheduledNotifyMinutes(1441)).toBe(60);
    expect(normalizeOrderScheduledNotifyMinutes(30)).toBe(30);
  });

  it('só avisa pedidos ativos, reais, próximos e ainda não avisados para o horário', () => {
    const base = {
      status: 'CONFIRMED',
      origin: 'whatsapp',
      scheduledFor,
      scheduledAlertedFor: null,
    };
    expect(isOrderScheduledAlertDue(base, 60, now)).toBe(true);
    expect(isOrderScheduledAlertDue({ ...base, status: 'AWAITING_REVIEW' }, 60, now)).toBe(true);
    expect(isOrderScheduledAlertDue({ ...base, status: 'COMPLETED' }, 60, now)).toBe(false);
    expect(isOrderScheduledAlertDue({ ...base, status: 'CANCELED' }, 60, now)).toBe(false);
    expect(isOrderScheduledAlertDue({ ...base, origin: 'simulation' }, 60, now)).toBe(false);
    expect(
      isOrderScheduledAlertDue({ ...base, scheduledFor: new Date(now.getTime() - 1) }, 60, now),
    ).toBe(false);
    expect(
      isOrderScheduledAlertDue(
        { ...base, scheduledFor: new Date(now.getTime() + 61 * 60_000) },
        60,
        now,
      ),
    ).toBe(false);
    expect(isOrderScheduledAlertDue({ ...base, scheduledAlertedFor: scheduledFor }, 60, now)).toBe(
      false,
    );
    expect(isOrderScheduledAlertDue({ ...base, scheduledAlertedFor: new Date(0) }, 60, now)).toBe(
      true,
    );
  });

  it('monta o aviso com pedido, cliente, horário e minutos restantes', () => {
    const payload = orderScheduledNotification({ ...candidate, _id: 'order-1' }, now);
    expect(payload.title).toBe('Pedido programado se aproximando');
    expect(payload.body).toContain('Pedido #105 de Patrícia Nunes');
    expect(payload.body).toContain('(em 30 min)');
    expect(payload.chatId).toBe(candidate.chatId);
    expect(payload.link).toBe('/#orders');
    expect(payload.url).toBe('/#orders');
    expect(payload.tag).toBe(`order-scheduled-order-1-${scheduledFor.getTime()}`);

    const withoutName = orderScheduledNotification(
      {
        _id: 'order-2',
        chatId: '556788888888@c.us',
        contactName: '',
        number: null,
        scheduledFor,
      },
      now,
    );
    expect(withoutName.body).toContain('Pedido de 556788888888');
  });

  it('avisa uma vez e registra a central antes do push', async () => {
    const emit = vi.fn();
    const created = await scanOrderScheduledAlerts({ emit, now });
    expect(created).toBe(1);
    expect(createNotificationMock).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ title: 'Pedido programado se aproximando' }),
      'order-scheduled',
    );
    expect(emit).toHaveBeenCalledWith(
      'account-1',
      'notification.created',
      expect.objectContaining({ _id: 'notification-1' }),
    );
    expect(sendNotificationMock).toHaveBeenCalled();
    expect(claimOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'account-1',
        scheduledFor,
        scheduledAlertedFor: { $ne: scheduledFor },
      }),
      { $set: { scheduledAlertedFor: scheduledFor } },
      { new: true },
    );
  });

  it('não duplica o aviso quando outra execução já reivindicou o pedido', async () => {
    mockClaim(null);
    const created = await scanOrderScheduledAlerts({ emit: vi.fn(), now });
    expect(created).toBe(0);
    expect(createNotificationMock).not.toHaveBeenCalled();
  });

  it('libera a reivindicação para tentar de novo se não conseguir registrar a notificação', async () => {
    createNotificationMock.mockRejectedValue(new Error('falha'));
    const reportError = vi.fn();
    const created = await scanOrderScheduledAlerts({ emit: vi.fn(), now, reportError });
    expect(created).toBe(0);
    expect(updateOrder).toHaveBeenCalledWith(
      { _id: 'order-1', userId: 'account-1', scheduledFor, scheduledAlertedFor: scheduledFor },
      { $unset: { scheduledAlertedFor: 1 } },
    );
    expect(reportError).toHaveBeenCalled();
  });

  it('não consulta pedidos quando a conta desligou a configuração', async () => {
    mockAccounts([
      { userId: 'account-1', orderScheduledNotifyEnabled: false, orderScheduledNotifyMinutes: 60 },
    ]);
    const created = await scanOrderScheduledAlerts({ emit: vi.fn(), now });
    expect(created).toBe(0);
    expect(findOrders).not.toHaveBeenCalled();
  });

  it('ignora pedidos de simulação e pedidos já avisados no mesmo horário', async () => {
    mockOrders([
      { ...candidate, origin: 'simulation' },
      { ...candidate, _id: 'order-2', scheduledAlertedFor: scheduledFor },
    ]);
    const created = await scanOrderScheduledAlerts({ emit: vi.fn(), now });
    expect(created).toBe(0);
    expect(claimOrder).not.toHaveBeenCalled();
  });
});

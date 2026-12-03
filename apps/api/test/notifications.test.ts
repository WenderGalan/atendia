import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/config.js', () => ({
  config: {
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    VAPID_SUBJECT: 'mailto:test@atendia.local',
  },
}));
vi.mock('../src/models.js', () => ({
  PushSubscription: { find: vi.fn(), deleteOne: vi.fn() },
  UserNotification: { create: vi.fn() },
}));

import { handoffNotification, pushConfigured, pushPublicKey } from '../src/notifications.js';

describe('notificações push', () => {
  it('fica desativado sem chaves VAPID', () => {
    expect(pushConfigured()).toBe(false);
    expect(pushPublicKey()).toBe('');
  });

  it('monta a notificação de atendimento com link para a conversa', () => {
    const payload = handoffNotification('556799999999@c.us', 'Cliente pediu ajuda');
    expect(payload.title).toBe('Atendimento solicitado');
    expect(payload.body).toContain('556799999999');
    expect(payload.body).toContain('Cliente pediu ajuda');
    expect(payload.chatId).toBe('556799999999@c.us');
    expect(payload.url).toBe('/?chat=556799999999%40c.us#inbox');
    expect(payload.tag).toBe('handoff-556799999999@c.us');
  });
});

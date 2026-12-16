import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    VAPID_SUBJECT: 'mailto:test@atendia.local',
  },
}));
vi.mock('../../src/db/models.js', () => ({
  PushSubscription: { find: vi.fn(), deleteOne: vi.fn() },
  UserNotification: { create: vi.fn() },
}));

import {
  handoffNotification,
  knowledgeAnalysisFailedNotification,
  knowledgeSuggestionsNotification,
  notificationEnabled,
  pushConfigured,
  pushPublicKey,
  teamNotificationEnabled,
} from '../../src/services/notifications.js';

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
    const named = handoffNotification('556799999999@c.us', 'Cliente pediu ajuda', 'Rafael Souza');
    expect(named.body).toContain('Rafael Souza');
    expect(named.body).not.toContain('556799999999');
  });

  it('mantém as notificações da equipe ligadas por padrão e respeita cada desativação', () => {
    expect(notificationEnabled(undefined)).toBe(true);
    expect(notificationEnabled(false)).toBe(false);
    expect(teamNotificationEnabled(undefined, 'handoff')).toBe(true);
    expect(teamNotificationEnabled({}, 'order')).toBe(true);
    expect(teamNotificationEnabled({ handoffNotifyEnabled: false }, 'handoff')).toBe(false);
    expect(teamNotificationEnabled({ handoffNotifyEnabled: false }, 'order')).toBe(true);
    expect(teamNotificationEnabled({ orderNotifyEnabled: false }, 'order')).toBe(false);
    expect(teamNotificationEnabled({ orderScheduledNotifyEnabled: false }, 'order-scheduled')).toBe(
      false,
    );
    expect(teamNotificationEnabled({ orderScheduledNotifyEnabled: false }, 'order')).toBe(true);
    expect(
      teamNotificationEnabled({ knowledgeCompletedNotifyEnabled: false }, 'knowledge-completed'),
    ).toBe(false);
    expect(
      teamNotificationEnabled({ knowledgeCompletedNotifyEnabled: false }, 'knowledge-failed'),
    ).toBe(true);
    expect(
      teamNotificationEnabled({ knowledgeFailedNotifyEnabled: false }, 'knowledge-failed'),
    ).toBe(false);
    expect(
      teamNotificationEnabled({ knowledgeFailedNotifyEnabled: false }, 'knowledge-completed'),
    ).toBe(true);
  });

  it('monta a notificação de tópicos com link para a revisão', () => {
    const payload = knowledgeSuggestionsNotification({
      runId: 'run-1',
      periodLabel: '04/11/2026 a 04/12/2026',
      analyzedChats: 42,
      suggestions: 7,
    });
    expect(payload.title).toBe('Sugestões de tópicos prontas');
    expect(payload.body).toContain('42 conversas');
    expect(payload.body).toContain('no período de 04/11/2026 a 04/12/2026');
    expect(payload.body).toContain('7 tópicos');
    expect(payload.link).toBe('/?knowledge=run-1#knowledge');
    expect(payload.url).toBe(payload.link);
    expect(payload.tag).toBe('knowledge-run-1');
  });

  it('monta a notificação de falha com link para tentar de novo', () => {
    const payload = knowledgeAnalysisFailedNotification('run-2', 'A análise foi interrompida.');
    expect(payload.title).toBe('Não foi possível analisar as conversas');
    expect(payload.body).toContain('A análise foi interrompida.');
    expect(payload.link).toBe('/?knowledge=run-2#knowledge');
  });
});

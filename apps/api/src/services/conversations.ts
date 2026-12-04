export type ConversationStateKind = 'AI' | 'WAITING_HUMAN' | 'HUMAN';

export type ConversationStateRow = {
  chatId: string;
  state: ConversationStateKind;
  contactName?: string | null;
  handoffReason?: string | null;
  assignedTo?: string | null;
  updatedAt?: Date | string | null;
};

export type StateChatItem = {
  chatId: string;
  id: string;
  name: string;
  pushname: string;
  picture: null;
  lastMessage: { body: string; timestamp: number } | null;
  conversation: {
    state: ConversationStateKind;
    handoffReason?: string | null;
    assignedTo?: string | null;
    order: unknown;
  };
};

/**
 * O WAHA lista apenas os chats recentes em `chats/overview`. Um atendimento pode
 * continuar aguardando no Mongo mesmo quando o chat não aparece nessa listagem
 * (por exemplo, conversas antigas ou identificadas por LID). Estes itens são
 * adicionados à inbox para que o badge e a fila não fiquem inconsistentes.
 */
export function missingStateChats(
  states: ConversationStateRow[],
  knownChatIds: Iterable<string>,
  orders: ReadonlyMap<string, unknown>,
): StateChatItem[] {
  const known = new Set(knownChatIds);
  return states
    .filter((state) => !known.has(state.chatId))
    .map((state) => {
      const updatedAt = state.updatedAt ? new Date(state.updatedAt) : null;
      const timestamp =
        updatedAt && !Number.isNaN(updatedAt.getTime())
          ? Math.floor(updatedAt.getTime() / 1000)
          : 0;
      return {
        chatId: state.chatId,
        id: state.chatId,
        name: state.contactName || '',
        pushname: '',
        picture: null,
        lastMessage: timestamp
          ? {
              body:
                state.state === 'WAITING_HUMAN'
                  ? 'Aguardando atendimento'
                  : 'Atendimento em andamento',
              timestamp,
            }
          : null,
        conversation: {
          state: state.state,
          ...(state.handoffReason ? { handoffReason: state.handoffReason } : {}),
          ...(state.assignedTo ? { assignedTo: state.assignedTo } : {}),
          order: orders.get(state.chatId) || null,
        },
      };
    });
}

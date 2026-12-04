type SendTyping = (session: string, chatId: string, typing: boolean) => Promise<unknown>;
type ActiveTyping = {
  session: string;
  chatId: string;
  version: number;
  timer?: ReturnType<typeof setTimeout>;
  expiresAt: number;
};

export function createTypingPresence(sendTyping: SendTyping, onError: (error: unknown) => void) {
  const active = new Map<string, ActiveTyping>();
  const pending = new Map<string, Promise<void>>();
  const keyOf = (userId: string, chatId: string) => `${userId}:${chatId}`;

  function send(key: string, entry: ActiveTyping, typing: boolean) {
    const previous = pending.get(key) ?? Promise.resolve();
    const next = previous
      .then(() => sendTyping(entry.session, entry.chatId, typing))
      .then(() => undefined)
      .catch(onError)
      .finally(() => {
        if (pending.get(key) === next) pending.delete(key);
      });
    pending.set(key, next);
  }

  function refresh(key: string, entry: ActiveTyping) {
    if (active.get(key) !== entry) return;
    if (Date.now() >= entry.expiresAt) {
      stopByKey(key);
      return;
    }
    send(key, entry, true);
    entry.timer = setTimeout(() => refresh(key, entry), 4000);
    entry.timer.unref?.();
  }

  function stopByKey(key: string) {
    const entry = active.get(key);
    if (!entry) return;
    active.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    send(key, entry, false);
  }

  return {
    start(userId: string, session: string, chatId: string, version: number) {
      const key = keyOf(userId, chatId);
      const current = active.get(key);
      if (current) {
        current.version = version;
        current.expiresAt = Date.now() + 90000;
        return;
      }
      const entry: ActiveTyping = {
        session,
        chatId,
        version,
        expiresAt: Date.now() + 90000,
      };
      active.set(key, entry);
      refresh(key, entry);
    },
    stop(userId: string, chatId: string, version?: number) {
      const key = keyOf(userId, chatId);
      const current = active.get(key);
      if (current && (version === undefined || current.version === version)) stopByKey(key);
    },
    stopAll() {
      for (const key of active.keys()) stopByKey(key);
    },
  };
}

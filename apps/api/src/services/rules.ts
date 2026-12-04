export type State = 'AI' | 'WAITING_HUMAN' | 'HUMAN';
export function canAutomate(
  input: {
    state: State;
    automationEnabled: boolean;
    temporaryPauseUntil?: Date | null;
    closedAt?: Date | null;
    messageTimestamp?: number;
    version: number;
    expectedVersion: number;
  },
  now = new Date(),
) {
  return (
    input.state === 'AI' &&
    input.automationEnabled &&
    input.version === input.expectedVersion &&
    (!input.temporaryPauseUntil || input.temporaryPauseUntil <= now) &&
    (!input.closedAt ||
      (!!input.messageTimestamp && input.messageTimestamp * 1000 > input.closedAt.getTime()))
  );
}
export function canRunInactivity(automationEnabled: boolean, state: State) {
  return automationEnabled && state === 'HUMAN';
}
export function storedCommands(value: unknown, fallback: string) {
  const lines = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\r?\n/)
      : [];
  const commands = lines
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
  return commands.length ? commands : [fallback];
}
export function normalizeCommands(value: string[]) {
  const commands = value.map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (
    !commands.length ||
    commands.length > 10 ||
    commands.some((x) => !/^\/[a-z0-9_-]{2,30}$/.test(x)) ||
    new Set(commands).size !== commands.length
  )
    throw new Error('Comandos inválidos ou duplicados');
  return commands;
}
export function matchCommand(
  text: string,
  assume: string[],
  close: string[],
  fromMe: boolean,
  quotedChat: string,
  currentChat: string,
) {
  if (!fromMe || !quotedChat || quotedChat !== currentChat) return null;
  const value = text.trim().toLowerCase();
  if (assume.includes(value)) return 'assume';
  if (close.includes(value)) return 'close';
  return null;
}
export function validKnowledgeSources(action: string, ids: string[], allowed: Set<string>) {
  return action !== 'reply' || (ids.length > 0 && ids.every((id) => allowed.has(id)));
}

import { describe, it, expect } from 'vitest';
import {
  asksCurrentTime,
  asksOpenNow,
  currentTimeReply,
  formatBusinessTime,
  isBusinessHoursTopic,
  parseCustomerHours,
  verifiedHoursReply,
  hasBusinessHoursEvidence,
} from '../../src/utils/businessTime.js';

const question =
  'Oi! Hoje o mercado funciona das 06:00 às 12:30 e das 15:00 às 20:00. Você poderia me dizer que horas são agora para confirmar se estamos abertos? 😊';
const zone = 'America/Campo_Grande';
const local = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 2, hour + 4, minute));

describe('horário atual no atendimento', () => {
  it('interpreta a pergunta e os dois períodos informados pelo cliente', () => {
    expect(asksCurrentTime(question)).toBe(true);
    expect(asksOpenNow(question)).toBe(true);
    expect(parseCustomerHours(question)?.map((period) => period.label)).toEqual([
      '06:00–12:30',
      '15:00–20:00',
    ]);
    expect(formatBusinessTime(local(16), zone)).toBe('16:00');
    expect(
      currentTimeReply('Qual dia da semana é hoje? Estamos abertos?', local(16), zone),
    ).toContain('quarta-feira, 2 de dezembro de 2026');
  });

  it('calcula abertura nos limites e informa que o horário não foi verificado', () => {
    expect(currentTimeReply(question, local(6), zone)).toContain('estaria aberto');
    expect(currentTimeReply(question, local(12, 30), zone)).toContain('estaria fechado');
    expect(currentTimeReply(question, local(15), zone)).toContain('estaria aberto');
    expect(currentTimeReply(question, local(20), zone)).toContain('estaria fechado');
    expect(currentTimeReply(question, local(16), zone)).toContain(
      'Não consigo confirmar se esses são os horários oficiais',
    );
  });

  it('evita calcular com intervalos inválidos e não inventa funcionamento', () => {
    expect(parseCustomerHours('Abre das 25:00 às 26:00')).toBeNull();
    expect(parseCustomerHours('Abre das 22:00 às 02:00')).toBeNull();
    expect(parseCustomerHours('Dias úteis: das 06:00 às 20:00')).toBeNull();
    expect(parseCustomerHours('Das 06:00 às 20:00, fechado aos domingos')).toBeNull();
    expect(
      parseCustomerHours('Das 6h às 12h30 e das 15h às 20h')?.map((period) => period.label),
    ).toEqual(['06:00–12:30', '15:00–20:00']);
    expect(parseCustomerHours('Hoje abre das 6h às 20h. Estamos fechados agora?')).not.toBeNull();
    expect(hasBusinessHoursEvidence('Consulte o horário em nossa página')).toBe(false);
    expect(hasBusinessHoursEvidence('Das 06:00 às 20:00')).toBe(true);
    expect(currentTimeReply('Estamos abertos agora?', local(16), zone)).toContain(
      'Não tenho um horário de funcionamento cadastrado',
    );
    expect(currentTimeReply('Que horas são agora?', local(16), zone)).toBe(
      'Agora são 16:00 no horário da loja.',
    );
    expect(
      isBusinessHoursTopic({ title: 'Horário de funcionamento', answer: 'Das 06:00 às 12:30' }),
    ).toBe(true);
    expect(isBusinessHoursTopic({ title: 'Entrega', answer: 'Entregamos em casa.' })).toBe(false);
    expect(
      verifiedHoursReply(
        'Estamos abertos agora?',
        'Das 06:00 às 12:30 e das 15:00 às 20:00',
        local(16),
        zone,
      ),
    ).toContain('estamos abertos');
    expect(
      verifiedHoursReply(
        'Estamos abertos agora?',
        'Das 06:00 às 12:30 e das 15:00 às 20:00',
        local(13),
        zone,
      ),
    ).toContain('estamos fechados');
    expect(
      verifiedHoursReply(
        'Estamos abertos agora?',
        'Dias úteis das 06:00 às 20:00',
        local(16),
        zone,
      ),
    ).toBeNull();
  });
});

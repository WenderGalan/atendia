import { describe, it, expect } from 'vitest';
import {
  finalizeSuggestions,
  isUsefulAnswer,
  isUsefulQuestion,
  isUsefulTitle,
  mergeCandidates,
  parseConsolidation,
  parseExtraction,
  parseJsonObject,
  prepareEvidence,
  type TopicCandidate,
  type TopicSuggestion,
} from '../../src/services/knowledgeSuggestions.js';

const conversation = prepareEvidence('1@c.us', 'Cliente 1', 'C1', [
  { id: 'answer', body: 'Retirada na loja até as 18h.', fromMe: true, timestamp: 2, type: 'chat' },
  { id: 'question', body: 'Posso retirar hoje?', fromMe: false, timestamp: 1, type: 'chat' },
  { id: 'media', body: 'Legenda', fromMe: false, timestamp: 3, hasMedia: true, type: 'image' },
])!;
const suggestion = (questionRef = 'C1-M1', answerRef = 'C1-M2', title = 'Retirada na loja') =>
  JSON.stringify({
    suggestions: [
      {
        title,
        category: 'Entrega',
        alternativeQuestions: ['Dá para retirar hoje?'],
        keywords: ['retirada', 'loja'],
        answer: 'Retirada na loja até as 18h.',
        questionRef,
        answerRef,
      },
    ],
  });

const baseSuggestion = (
  title: string,
  chatId: string,
  question: string,
  answer: string,
): TopicSuggestion => ({
  title,
  category: 'Entrega',
  alternativeQuestions: [],
  keywords: [],
  answer,
  occurrences: 1,
  source: { chatId, name: chatId, question, answer },
  evidence: [{ chatId, name: chatId, question, answer }],
});

describe('sugestões a partir de conversas', () => {
  it('ordena as mensagens e usa somente texto com pergunta e resposta', () => {
    expect(conversation.messages.map((message) => message.id)).toEqual(['question', 'answer']);
    expect(parseExtraction(suggestion(), [conversation], ['Entrega'], [])[0]).toMatchObject({
      category: 'Entrega',
      occurrences: 1,
      source: {
        chatId: '1@c.us',
        questionMessageId: 'question',
        answerMessageId: 'answer',
      },
    });
  });

  it('descarta referências inválidas, papéis invertidos e respostas anteriores à pergunta', () => {
    expect(parseExtraction(suggestion('C1-M1', 'C2-M2'), [conversation], [], [])).toEqual([]);
    expect(parseExtraction(suggestion('C1-M2', 'C1-M1'), [conversation], [], [])).toEqual([]);
  });

  it('não sugere título já presente na base', () => {
    expect(
      parseExtraction(suggestion(), [conversation], ['Entrega'], ['Retirada na loja']),
    ).toEqual([]);
  });

  it('ignora conversas sem resposta textual', () => {
    expect(
      prepareEvidence('2@c.us', 'Cliente 2', 'C2', [
        { body: 'Qual o preço?', fromMe: false, type: 'chat' },
      ]),
    ).toBeNull();
  });

  it('filtra mensagens pelo período informado', () => {
    const dated = prepareEvidence(
      '3@c.us',
      'Cliente 3',
      'C3',
      [
        {
          id: 'old-question',
          body: 'Pergunta antiga sobre entrega?',
          fromMe: false,
          timestamp: 50,
        },
        { id: 'question', body: 'Vocês entregam hoje?', fromMe: false, timestamp: 100 },
        { id: 'answer', body: 'Entregamos hoje até as 18h.', fromMe: true, timestamp: 200 },
      ],
      { from: 100_000, to: 250_000 },
    )!;
    expect(dated.messages.map((message) => message.id)).toEqual(['question', 'answer']);
  });

  it('rejeita saudações, agradecimentos e títulos genéricos', () => {
    expect(isUsefulQuestion('Oi, tudo bem?')).toBe(false);
    expect(isUsefulAnswer('Ok, obrigado!')).toBe(false);
    expect(isUsefulTitle('Dúvida')).toBe(false);
    expect(isUsefulTitle('Retirada na loja')).toBe(true);
  });

  it('mescla tópicos repetidos e conta conversas distintas', () => {
    const merged = mergeCandidates([
      baseSuggestion(
        'Retirada na loja',
        '1@c.us',
        'Posso retirar hoje?',
        'Retirada na loja até as 18h.',
      ),
      baseSuggestion(
        'Retirada na loja',
        '2@c.us',
        'Dá para retirar?',
        'Retirada na loja até as 18h, com o pedido em mãos.',
      ),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].occurrences).toBe(2);
    expect(merged[0].evidence).toHaveLength(2);
  });

  it('consolida usando os IDs dos candidatos e descarta referências inventadas', () => {
    const candidates: TopicCandidate[] = [
      {
        ...baseSuggestion(
          'Retirada na loja',
          '1@c.us',
          'Posso retirar hoje?',
          'Retirada na loja até as 18h.',
        ),
        id: 'T1',
      },
      {
        ...baseSuggestion(
          'Retirada no balcão',
          '2@c.us',
          'Dá para retirar?',
          'Retirada no balcão até as 18h.',
        ),
        id: 'T2',
      },
    ];
    const raw = JSON.stringify({
      topics: [
        {
          title: 'Retirada na loja',
          category: 'Entrega',
          alternativeQuestions: ['Dá para retirar?'],
          keywords: ['retirada'],
          answer: 'Retirada na loja até as 18h.',
          sources: ['T1', 'T2', 'T9'],
        },
      ],
    });
    const result = parseConsolidation(raw, candidates, ['Entrega'], []);
    expect(result).toHaveLength(1);
    expect(result[0].occurrences).toBe(2);
    expect(result[0].evidence).toHaveLength(2);
  });

  it('faz parsing tolerante a cercas de código', () => {
    expect(parseJsonObject('```json\n{"suggestions":[]}\n```')).toEqual({ suggestions: [] });
  });

  it('mantém no máximo 30 sugestões e remove títulos já cadastrados', () => {
    const suggestions = Array.from({ length: 35 }, (_, index) =>
      baseSuggestion(
        `Tópico número ${index}`,
        `${index}@c.us`,
        `Pergunta número ${index}?`,
        `Resposta factual número ${index} com detalhes.`,
      ),
    );
    const result = finalizeSuggestions(suggestions, ['Tópico número 0']);
    expect(result).toHaveLength(30);
    expect(result.some((item) => item.title === 'Tópico número 0')).toBe(false);
  });
});

import { describe, it, expect } from 'vitest';
import { prepareEvidence, parseSuggestions } from '../src/knowledgeSuggestions.js';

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
        alternativeQuestions: [],
        keywords: ['retirada'],
        answer: 'Retirada na loja até as 18h.',
        questionRef,
        answerRef,
      },
    ],
  });

describe('sugestões a partir de conversas', () => {
  it('ordena as mensagens e usa somente texto com pergunta e resposta', () => {
    expect(conversation.messages.map((m) => m.id)).toEqual(['question', 'answer']);
    expect(parseSuggestions(suggestion(), [conversation], [])[0].source).toMatchObject({
      chatId: '1@c.us',
      questionMessageId: 'question',
      answerMessageId: 'answer',
    });
  });
  it('descarta referências inválidas, papéis invertidos e respostas anteriores à pergunta', () => {
    expect(parseSuggestions(suggestion('C1-M1', 'C2-M2'), [conversation], [])).toEqual([]);
    expect(parseSuggestions(suggestion('C1-M2', 'C1-M1'), [conversation], [])).toEqual([]);
  });
  it('não sugere título já presente na base', () => {
    expect(parseSuggestions(suggestion(), [conversation], ['Retírada na loja'])).toEqual([]);
  });
  it('ignora conversas sem resposta textual', () => {
    expect(
      prepareEvidence('2@c.us', 'Cliente 2', 'C2', [
        { body: 'Qual o preço?', fromMe: false, type: 'chat' },
      ]),
    ).toBeNull();
  });
});

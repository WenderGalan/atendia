import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  KnowledgeTopic: { findOneAndUpdate: vi.fn(), deleteOne: vi.fn() },
  Settings: { find: vi.fn() },
}));

import {
  additionalInstructionsTopic,
  syncAdditionalInstructionsTopic,
} from '../../src/services/additionalInstructionsTopic.js';
import { KnowledgeTopic } from '../../src/db/models.js';

describe('tópico das instruções adicionais', () => {
  beforeEach(() => vi.clearAllMocks());

  it('mantém as instruções como fonte única e pesquisável por perguntas de identidade', async () => {
    const instructions = 'Você é o Troquinho, assistente virtual dos supermercados Sem Troco.';
    await syncAdditionalInstructionsTopic('user-1', instructions);
    await syncAdditionalInstructionsTopic('user-1', instructions + ' Responda em português.');
    expect(KnowledgeTopic.findOneAndUpdate).toHaveBeenCalledTimes(2);
    const [filter, update, options] = vi.mocked(KnowledgeTopic.findOneAndUpdate).mock.calls[1];
    expect(filter).toEqual({ userId: 'user-1', source: 'additional_instructions' });
    expect(options).toMatchObject({ upsert: true });
    expect(update).toEqual({
      $set: additionalInstructionsTopic(instructions + ' Responda em português.'),
    });
    expect(additionalInstructionsTopic(instructions).alternativeQuestions).toContain(
      'Quem é você?',
    );
  });

  it('remove o tópico quando as instruções ficam vazias', async () => {
    await syncAdditionalInstructionsTopic('user-1', '  ');
    expect(KnowledgeTopic.deleteOne).toHaveBeenCalledWith({
      userId: 'user-1',
      source: 'additional_instructions',
    });
    expect(KnowledgeTopic.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

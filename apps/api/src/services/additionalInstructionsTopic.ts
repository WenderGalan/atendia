import { KnowledgeTopic, Settings } from '../db/models.js';

export const additionalInstructionsSource = 'additional_instructions' as const;

export function additionalInstructionsTopic(instructions: string) {
  return {
    source: additionalInstructionsSource,
    title: 'Sobre o assistente e o comércio',
    categories: [],
    alternativeQuestions: [
      'Quem é você?',
      'Qual é o seu nome?',
      'Você é um assistente virtual?',
      'Para qual comércio você trabalha?',
      'Quem está falando comigo?',
    ],
    keywords: ['identidade do assistente', 'nome do assistente', 'nome do comércio'],
    answer: instructions.trim(),
    enabled: true,
  };
}

export async function syncAdditionalInstructionsTopic(userId: string, instructions: string) {
  const filter = { userId, source: additionalInstructionsSource };
  if (!instructions.trim()) {
    await KnowledgeTopic.deleteOne(filter);
    return;
  }
  await KnowledgeTopic.findOneAndUpdate(
    filter,
    { $set: additionalInstructionsTopic(instructions) },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

export async function migrateAdditionalInstructionsTopics() {
  const settings = Settings.find().select('userId additionalInstructions').lean();
  for await (const row of settings)
    await syncAdditionalInstructionsTopic(String(row.userId), row.additionalInstructions || '');
}

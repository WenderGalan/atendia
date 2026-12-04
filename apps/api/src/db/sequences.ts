import { Settings } from './models.js';

export async function nextSequence(userId: string, field: 'orderSequence' | 'deliverySequence') {
  const settings = await Settings.findOneAndUpdate(
    { userId },
    { $inc: { [field]: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return Number(settings?.[field]) || 1;
}

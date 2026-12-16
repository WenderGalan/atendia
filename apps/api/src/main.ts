import mongoose from 'mongoose';
import staticFiles from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { buildApp } from './app.js';
import { config } from './config.js';
import { Conversation, Order, migrateLegacyCommands } from './db/models.js';
import { migrateCategories, migrateTopicCategories } from './services/categories.js';
import { migrateAdditionalInstructionsTopics } from './services/additionalInstructionsTopic.js';
import { emit, startJobs, stopJobs } from './services/engine.js';
import {
  startKnowledgeAnalysisWorker,
  stopKnowledgeAnalysisWorker,
} from './services/knowledgeAnalysis.js';
import { startWaitingAlerts, stopWaitingAlerts } from './services/waitingAlerts.js';
import {
  startOrderScheduledAlerts,
  stopOrderScheduledAlerts,
} from './services/orderScheduleAlerts.js';
import {
  startPaymentWebhookWorker,
  stopPaymentWebhookWorker,
} from './services/paymentWebhookWorker.js';

const app = await buildApp();
await mongoose.connect(config.MONGO_URL);
await Promise.all([
  Conversation.updateMany({ contactName: '[object Object]' }, { $set: { contactName: '' } }).catch(
    () => {},
  ),
  Order.updateMany({ contactName: '[object Object]' }, { $set: { contactName: '' } }).catch(
    () => {},
  ),
]);
await migrateLegacyCommands();
await migrateTopicCategories();
await migrateCategories();
await migrateAdditionalInstructionsTopics();
startJobs();
startWaitingAlerts(emit, (error, context) => app.log.warn({ err: error }, context));
startOrderScheduledAlerts(emit, (error, context) => app.log.warn({ err: error }, context));
startKnowledgeAnalysisWorker(app.log);
startPaymentWebhookWorker(app.log);
if (process.env.NODE_ENV === 'production') {
  const root = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (!existsSync(root)) throw new Error('Build web ausente. Execute npm run build.');
  await app.register(staticFiles, { root, prefix: '/' });
}
await app.listen({ host: config.API_HOST, port: config.API_PORT });
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, async () => {
    stopJobs();
    stopWaitingAlerts();
    stopOrderScheduledAlerts();
    stopKnowledgeAnalysisWorker();
    stopPaymentWebhookWorker();
    await app.close();
    await mongoose.disconnect();
    process.exit(0);
  });

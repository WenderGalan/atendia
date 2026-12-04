import mongoose from 'mongoose';
import argon2 from 'argon2';
import { config } from '../apps/api/src/config.js';
import {
  AnalyticsEvent,
  AutomationJob,
  Conversation,
  CustomerAddress,
  KnowledgeCategory,
  KnowledgeSuggestionRun,
  KnowledgeTopic,
  Order,
  PushSubscription,
  Settings,
  Simulation,
  StandaloneDelivery,
  User,
  UserNotification,
  WhatsappSession,
  userSettings,
} from '../apps/api/src/db/models.js';

const password = 'E2eTestPassword123!';

export async function deleteAccount(login: string) {
  const user = await User.findOne({ login }).select('_id');
  if (!user) return;
  const filter = { userId: user._id };
  await Promise.all([
    AnalyticsEvent.deleteMany(filter),
    AutomationJob.deleteMany(filter),
    Conversation.deleteMany(filter),
    CustomerAddress.deleteMany(filter),
    KnowledgeCategory.deleteMany(filter),
    KnowledgeSuggestionRun.deleteMany(filter),
    KnowledgeTopic.deleteMany(filter),
    Order.deleteMany(filter),
    PushSubscription.deleteMany(filter),
    Settings.deleteMany(filter),
    Simulation.deleteMany(filter),
    StandaloneDelivery.deleteMany(filter),
    UserNotification.deleteMany(filter),
    WhatsappSession.deleteMany(filter),
    User.deleteOne({ _id: user._id }),
  ]);
}

export async function createAccount() {
  const login = `e2e_${Date.now()}`;
  const user = await User.create({
    name: 'Teste E2E',
    login,
    passwordHash: await argon2.hash(password),
  });
  const settings = await userSettings(String(user._id));
  settings.ordersEnabled = true;
  settings.simulationEnabled = true;
  settings.automationEnabled = true;
  settings.attendantAvailable = false;
  settings.attendantScheduleEnabled = false;
  settings.orderDeliveryEnabled = true;
  settings.orderPickupEnabled = true;
  settings.deliveryQuoteEnabled = false;
  settings.storeAddress = {
    street: 'Rua da Loja',
    number: '10',
    complement: '',
    neighborhood: 'Centro',
    city: 'Campo Grande',
    state: 'MS',
    postalCode: '79000-000',
    reference: '',
  };
  await settings.save();
  return { login, password, userId: String(user._id) };
}

async function main() {
  const [action, login] = process.argv.slice(2);
  await mongoose.connect(config.MONGO_URL);
  try {
    if (action === 'create') {
      const account = await createAccount();
      process.stdout.write(`${JSON.stringify(account)}\n`);
      return;
    }
    if (action === 'delete' && login) {
      await deleteAccount(login);
      return;
    }
    throw new Error('Use create ou delete <login>');
  } finally {
    await mongoose.disconnect();
  }
}

if (['create', 'delete'].includes(process.argv[2] || ''))
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

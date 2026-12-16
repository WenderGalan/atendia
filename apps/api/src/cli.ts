import mongoose from 'mongoose';
import argon2 from 'argon2';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { config } from './config.js';
import {
  AnalyticsEvent,
  AutomationJob,
  Conversation,
  CustomerAddress,
  StandaloneDelivery,
  KnowledgeCategory,
  KnowledgeSuggestionRun,
  KnowledgeTopic,
  MercadoPagoConnection,
  Order,
  Payment,
  PaymentEvent,
  PushSubscription,
  Settings,
  Simulation,
  User,
  UserNotification,
  WhatsappSession,
  userSettings,
  userSession,
} from './db/models.js';
import { ensureCategories } from './services/categories.js';
import { waha } from './integrations/waha.js';
const command = process.argv[2];
const rl = readline.createInterface({ input: stdin, output: stdout });
async function ask(label: string) {
  return (await rl.question(label)).trim();
}
async function password() {
  rl.close();
  stdout.write('Senha (mínimo de 6 caracteres; não será exibida): ');
  stdin.setRawMode?.(true);
  stdin.resume();
  let value = '';
  await new Promise<void>((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      for (const c of chunk.toString()) {
        if (c === '\r' || c === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode?.(false);
          stdout.write('\n');
          resolve();
          return;
        }
        if (c === '\u0003') {
          stdin.off('data', onData);
          stdin.setRawMode?.(false);
          reject(new Error('Cancelado'));
          return;
        }
        if (c === '\u007f') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
  if (value.length < 6) throw new Error('Senha deve ter ao menos 6 caracteres');
  return value;
}
async function deleteUser() {
  const users = await User.find().select('name login enabled').sort({ login: 1 }).lean();
  if (!users.length) {
    stdout.write('Nenhum usuário cadastrado.\n');
    return;
  }
  stdout.write('Usuários cadastrados:\n');
  users.forEach((user, index) =>
    stdout.write(
      `${index + 1}. ${user.name} (${user.login}) — ${user.enabled ? 'ativo' : 'inativo'}\n`,
    ),
  );
  const answer = await ask('Número do usuário para excluir (0 para cancelar): ');
  if (answer === '0') {
    stdout.write('Operação cancelada.\n');
    return;
  }
  const index = Number(answer);
  if (!/^\d+$/.test(answer) || !Number.isSafeInteger(index) || index < 1 || index > users.length)
    throw new Error('Escolha um número da lista.');
  const selected = users[index - 1]!;
  const confirmation = await ask(
    `Para excluir ${selected.name} e todos os dados da conta, digite o login ${selected.login}: `,
  );
  if (confirmation !== selected.login) {
    stdout.write('Operação cancelada.\n');
    return;
  }
  const user = await User.findById(selected._id).select('_id login');
  if (!user || user.login !== selected.login)
    throw new Error('Usuário não encontrado; execute o comando novamente.');
  const session = await WhatsappSession.findOne({ userId: user._id });
  if (session) {
    try {
      await waha.deleteSession(session.wahaSessionName);
    } catch (error) {
      if (!String(error).includes('WAHA 404')) throw error;
    }
  }
  const filter = { userId: user._id };
  await Promise.all([
    AnalyticsEvent.deleteMany(filter),
    AutomationJob.deleteMany(filter),
    Conversation.deleteMany(filter),
    CustomerAddress.deleteMany(filter),
    StandaloneDelivery.deleteMany(filter),
    KnowledgeCategory.deleteMany(filter),
    KnowledgeSuggestionRun.deleteMany(filter),
    KnowledgeTopic.deleteMany(filter),
    Order.deleteMany(filter),
    MercadoPagoConnection.deleteMany(filter),
    Payment.deleteMany(filter),
    PaymentEvent.deleteMany(filter),
    PushSubscription.deleteMany(filter),
    Settings.deleteMany(filter),
    Simulation.deleteMany(filter),
    UserNotification.deleteMany(filter),
    WhatsappSession.deleteMany(filter),
  ]);
  await User.deleteOne({ _id: user._id });
  stdout.write(`Usuário ${selected.login} e dados associados excluídos.\n`);
}
try {
  await mongoose.connect(config.MONGO_URL);
  if (command === 'create') {
    const name = await ask('Nome: '),
      login = (await ask('Login: ')).toLowerCase();
    const hash = await argon2.hash(await password(), { type: argon2.argon2id });
    const user = await User.create({ name, login, passwordHash: hash });
    await userSettings(String(user._id));
    await userSession(String(user._id));
    await ensureCategories(String(user._id));
    stdout.write(`Criado: ${login}\n`);
  } else if (command === 'list') {
    const users = await User.find().select('name login enabled').lean();
    for (const user of users)
      stdout.write(`${user.login}\t${user.name}\t${user.enabled ? 'ativo' : 'inativo'}\n`);
  } else if (command === 'reset-password') {
    const login = (await ask('Login: ')).toLowerCase();
    const user = await User.findOne({ login });
    if (!user) throw new Error('Usuário não encontrado');
    user.passwordHash = await argon2.hash(await password(), { type: argon2.argon2id });
    user.sessionHashes = [];
    await user.save();
    stdout.write('Senha alterada\n');
  } else if (command === 'disable') {
    const login = (await ask('Login: ')).toLowerCase();
    await User.updateOne({ login }, { $set: { enabled: false } });
    stdout.write('Usuário desativado\n');
  } else if (command === 'delete') await deleteUser();
  else throw new Error('Comando inválido');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rl.close();
  await mongoose.disconnect();
}

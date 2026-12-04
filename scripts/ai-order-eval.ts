import mongoose from 'mongoose';
import { config } from '../apps/api/src/config.js';
import { Settings, Simulation, Order } from '../apps/api/src/db/models.js';
import { createAccount, deleteAccount } from './e2e-account.js';

type Account = { login: string; password: string; userId: string };
type Scenario = 'delivery' | 'uber';
const base = process.env.API_BASE || 'http://127.0.0.1:8787';
const origin = 'http://127.0.0.1:5173';
const scenarios: Scenario[] = (process.env.SCENARIO as Scenario)
  ? [process.env.SCENARIO as Scenario]
  : ['delivery', 'uber'];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function configure(userId: string, scenario: Scenario) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Configurações não encontradas');
  settings.ordersEnabled = true;
  settings.simulationEnabled = true;
  settings.automationEnabled = true;
  settings.attendantAvailable = false;
  settings.attendantScheduleEnabled = false;
  settings.orderDeliveryEnabled = true;
  settings.orderPickupEnabled = true;
  settings.deliveryQuoteEnabled = scenario === 'uber';
  if (scenario === 'uber') {
    settings.uberCustomerId = 'test-customer';
    settings.uberClientId = 'test-client';
    settings.uberClientSecret = 'test-secret';
  }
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
}

async function runScenario(scenario: Scenario) {
  const account = (await createAccount()) as Account;
  try {
    await configure(account.userId, scenario);
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: account.login, password: account.password }),
    });
    if (!login.ok) throw new Error(`login ${login.status}`);
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    if (!cookie) throw new Error('login sem cookie');
    const send = async (text: string) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const response = await fetch(`${base}/api/simulation`, {
          method: 'POST',
          headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (response.status === 429) {
          const retry = Number(response.headers.get('retry-after')) || 30;
          await sleep((retry + 2) * 1000);
          continue;
        }
        if (response.status === 502 || response.status === 504) {
          await sleep(3_000);
          continue;
        }
        const body = await response.json();
        if (!response.ok) throw new Error(`simulação ${response.status}: ${JSON.stringify(body)}`);
        return body;
      }
      throw new Error('limite de requisições da simulação');
    };
    const lastBot = (body: any) =>
      (body.items || [])
        .filter((item: any) => !item.fromMe && item.action !== 'customer')
        .map((item: any) => item.body)
        .at(-1) || '';
    const steps =
      scenario === 'uber'
        ? [
            'Quero 10 quilos de carne moída.',
            'Entrega.',
            'Rua das Flores, 123, Centro, Campo Grande.',
            'Pode ser o quanto antes.',
            'Não sei o CEP nem a UF.',
            'Pode ser.',
          ]
        : [
            'Quero 10 quilos de carne moída.',
            'Entrega.',
            'Rua das Flores, 123, Centro, Campo Grande.',
            'Pode ser o quanto antes.',
            'Pode ser.',
          ];
    const transcript: { cliente: string; ia: string }[] = [];
    let state: any;
    for (const [index, text] of steps.entries()) {
      state = await send(text);
      const ia = lastBot(state);
      transcript.push({ cliente: text, ia });
      if (index === 1 && /prefere.*entrega ou retirada|entrega ou retirada\?/i.test(ia))
        throw new Error('pergunta de entrega/retirada repetida');
      if (index === 1 && !/endere|rua|n[uú]mero/i.test(ia))
        throw new Error('endereço não pedido depois da modalidade');
      if (scenario === 'uber' && index === 3 && !/CEP|UF|bairro/i.test(ia))
        throw new Error('CEP/UF/bairro não pedidos com a Uber pronta');
      if (scenario === 'uber' && index === 4 && /CEP|UF|bairro/i.test(ia))
        throw new Error('CEP/UF/bairro repetidos');
      if (scenario === 'delivery' && index === 2 && /CEP|UF|bairro/i.test(ia))
        throw new Error('CEP/UF/bairro pedidos com a Uber desligada');
    }
    if (state.state !== 'WAITING_HUMAN')
      throw new Error(`estado final ${state.state}: ${JSON.stringify(transcript)}`);
    const order = await Order.findOne({ userId: account.userId, origin: 'simulation' }).lean();
    if (!order) throw new Error('pedido não criado');
    const simulation = await Simulation.findOne({ userId: account.userId }).lean();
    return {
      scenario,
      ok: true,
      transcript,
      order: { status: order.status, fulfillment: order.fulfillment },
      state: simulation?.state,
    };
  } finally {
    await deleteAccount(account.login);
  }
}

async function main() {
  await mongoose.connect(config.MONGO_URL);
  try {
    const results = [];
    for (const scenario of scenarios) results.push(await runScenario(scenario));
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync('.tmp/ai-eval', { recursive: true });
    const file = `.tmp/ai-eval/${Date.now()}.json`;
    writeFileSync(file, JSON.stringify(results, null, 2));
    for (const result of results)
      console.log(`✓ ${result.scenario}: pedido ${result.order.status}`);
    console.log(`Relatório: ${file}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

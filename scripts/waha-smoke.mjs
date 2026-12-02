import argon2 from 'argon2';
import { config } from '../apps/api/dist/config.js';
import {
  mongoose,
  User,
  WhatsappSession,
  Settings,
  Conversation,
  AutomationJob,
} from '../apps/api/dist/models.js';
const password = 'TemporaryTestPassword123!';
await mongoose.connect(config.MONGO_URL);
const user = await User.create({
  name: 'WAHA Smoke',
  login: 'test_waha_' + Date.now(),
  passwordHash: await argon2.hash(password),
});
let sessionName;
try {
  const origin = { Origin: config.WEB_ORIGIN, 'Content-Type': 'application/json' };
  const login = await fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ login: user.login, password }),
  });
  if (!login.ok) throw new Error('login ' + login.status);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const start = await fetch(
    `${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/whatsapp/connect`,
    { method: 'POST', headers: { Origin: config.WEB_ORIGIN, Cookie: cookie } },
  );
  if (!start.ok) throw new Error('connect ' + start.status + ' ' + (await start.text()));
  const session = await fetch(
    `${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/whatsapp/session`,
    { headers: { Cookie: cookie } },
  );
  const state = await session.json();
  sessionName = `user_${user._id}`;
  const remote = await fetch(`${config.WAHA_URL}/api/sessions/${encodeURIComponent(sessionName)}`, {
    headers: { 'X-Api-Key': config.WAHA_API_KEY },
  });
  const details = await remote.json();
  if (details.engine?.engine !== 'GOWS') throw new Error('WAHA session is not GOWS');
  if (
    !details.config?.webhooks?.some((w) =>
      w.customHeaders?.some((h) => h.name === 'X-Atendia-Webhook-Secret'),
    )
  )
    throw new Error('Webhook auth missing');
  let qr;
  for (let i = 0; i < 20; i++) {
    qr = await fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/whatsapp/qr`, {
      headers: { Cookie: cookie },
    });
    if (qr.status === 200) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  if (qr?.status !== 200) throw new Error(`QR unavailable: ${qr?.status}`);
  console.log(
    JSON.stringify({
      connect: start.status,
      session: state.status,
      qrStatus: qr.status,
      qrType: qr.headers.get('content-type'),
      engine: details.engine?.engine,
      webhookAuthenticated: true,
    }),
  );
} finally {
  if (sessionName)
    await fetch(`${config.WAHA_URL}/api/sessions/${encodeURIComponent(sessionName)}`, {
      method: 'DELETE',
      headers: { 'X-Api-Key': config.WAHA_API_KEY },
    }).catch(() => {});
  const id = user._id;
  await Promise.all([
    User.deleteOne({ _id: id }),
    WhatsappSession.deleteMany({ userId: id }),
    Settings.deleteMany({ userId: id }),
    Conversation.deleteMany({ userId: id }),
    AutomationJob.deleteMany({ userId: id }),
  ]);
  await mongoose.disconnect();
}

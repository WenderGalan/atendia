import mongoose from 'mongoose';
import { config } from '../../config.js';

export async function health() {
  let wahaOk = false;
  try {
    const response = await fetch(`${config.WAHA_URL}/api/server/status`, {
      headers: { 'X-Api-Key': config.WAHA_API_KEY },
      signal: AbortSignal.timeout(2000),
    });
    wahaOk = response.ok;
  } catch {}
  return {
    api: 'ok',
    mongo: mongoose.connection.readyState === 1 ? 'ok' : 'unavailable',
    waha: wahaOk ? 'ok' : 'unavailable',
  };
}

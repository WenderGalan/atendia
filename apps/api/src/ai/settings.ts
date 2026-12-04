import { Settings } from '../db/models.js';
import {
  attendantScheduleSchema,
  weekdayNames,
  type AttendantDay,
} from '../services/attendantSchedule.js';
import { chatCompletion } from './client.js';
import {
  AUTOMATIC_FOOTER_SYSTEM,
  SETTINGS_MESSAGE_SYSTEM,
  attendantScheduleSystemPrompt,
  automaticFooterUserPrompt,
  settingsMessageFields,
  settingsMessagePurposes,
  settingsMessageUserPrompt,
  type SettingsMessageField,
} from './prompts.js';
import { scheduleResponseSchema } from './schemas.js';

export { settingsMessageFields, type SettingsMessageField };

export async function generateSettingsMessage(
  userId: string,
  field: SettingsMessageField,
  additionalInstructions: string,
) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  const raw = await chatCompletion({
    task: 'settingsMessage',
    temperature: settings.temperature,
    reasoningEffort: settings.reasoningEffort,
    messages: [
      { role: 'system', content: SETTINGS_MESSAGE_SYSTEM },
      {
        role: 'user',
        content: settingsMessageUserPrompt({
          purpose: settingsMessagePurposes[field],
          additionalInstructions,
        }),
      },
    ],
  });
  const text = raw.trim();
  if (!text || text.length > 1000) throw new Error('Mensagem gerada inválida. Tente novamente.');
  return text;
}

export async function generateAttendantSchedule(
  userId: string,
  description: string,
): Promise<AttendantDay[]> {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  const raw = await chatCompletion({
    task: 'attendantSchedule',
    temperature: settings.temperature,
    reasoningEffort: settings.reasoningEffort,
    messages: [
      { role: 'system', content: attendantScheduleSystemPrompt(weekdayNames) },
      { role: 'user', content: description },
    ],
  });
  let result: unknown;
  try {
    result = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  } catch {
    throw Object.assign(
      new Error('Agenda gerada inválida. Tente descrever os dias e horários novamente.'),
      { statusCode: 502 },
    );
  }
  const parsed = scheduleResponseSchema.safeParse(result);
  if (!parsed.success)
    throw Object.assign(
      new Error('Agenda gerada inválida. Tente descrever os dias e horários novamente.'),
      { statusCode: 502 },
    );
  if (parsed.data.error.trim())
    throw Object.assign(new Error(`Agenda: ${parsed.data.error.trim()}`), { statusCode: 400 });
  const schedule = attendantScheduleSchema.safeParse(parsed.data.days);
  if (!schedule.success)
    throw Object.assign(
      new Error('Agenda gerada inválida. Revise os horários informados e tente novamente.'),
      { statusCode: 502 },
    );
  return schedule.data;
}

export async function improveAutomaticReplyFooter(
  userId: string,
  currentText: string,
  additionalInstructions: string,
) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  const raw = await chatCompletion({
    task: 'automaticFooter',
    temperature: settings.temperature,
    reasoningEffort: settings.reasoningEffort,
    messages: [
      { role: 'system', content: AUTOMATIC_FOOTER_SYSTEM },
      {
        role: 'user',
        content: automaticFooterUserPrompt({ currentText, additionalInstructions }),
      },
    ],
  });
  const text = raw.trim();
  if (!text || text.length > 500) throw new Error('Rodapé gerado inválido. Tente novamente.');
  return text;
}

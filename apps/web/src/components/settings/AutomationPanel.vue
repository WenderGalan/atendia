<script setup lang="ts">
import { RefreshCw, Sparkles, Bot, Plus, Trash2 } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  attendantDayNames,
  generatingMessage,
  messageGenerationErrors,
  scheduleComposerOpen,
  schedulePrompt,
  generatingSchedule,
  scheduleError,
  error,
  busy,
  editor,
  settings,
  addAttendantInterval,
  generateAttendantSchedule,
  generateMessage,
} = useAppContext();

function onAutomationEnabledChange(event: Event) {
  if (!settings.value) return;
  if ((event.target as HTMLInputElement).checked) settings.value.attendantAvailable = true;
}
</script>

<template>
  <div v-if="settings" class="panel settings-card settings-automation">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Bot :size="20" />
      Automação
    </h2>
    <div>
      <label class="flex gap-2">
        <input type="checkbox" v-model="settings.simulationEnabled" />
        Mostrar conversa de simulação
      </label>
      <p class="help-text">
        Exibe uma conversa de teste na lista, mesmo sem WhatsApp conectado. Envie mensagens como
        cliente para verificar as respostas da IA, sem envio real.
      </p>
    </div>
    <div>
      <label class="flex gap-2">
        <input
          type="checkbox"
          v-model="settings.automationEnabled"
          @change="onAutomationEnabledChange"
        />
        Respostas automáticas ativas
      </label>
      <p class="help-text">
        Quando desligada, a IA não envia respostas. O painel continua disponível para atendimento
        humano.
      </p>
    </div>
    <div>
      <label class="flex gap-2">
        <input type="checkbox" v-model="settings.attendantAvailable" />
        Atendente disponível
      </label>
      <p class="help-text">
        Se estiver desligado, clientes encaminhados recebem a mensagem de indisponibilidade.
      </p>
    </div>
    <div class="attendant-schedule-editor">
      <div class="attendant-schedule-heading">
        <div>
          <h3>Horários do atendente</h3>
          <p>
            Defina quando a equipe pode receber novos atendimentos. Fora desses horários, a
            automação encaminha a conversa e envia a mensagem de indisponibilidade.
          </p>
        </div>
        <button
          class="btn btn-soft"
          type="button"
          :aria-expanded="scheduleComposerOpen"
          @click="scheduleComposerOpen = !scheduleComposerOpen"
        >
          <Sparkles :size="16" />
          Gerar agenda com IA
        </button>
      </div>
      <label class="attendant-schedule-switch">
        <input type="checkbox" v-model="settings.attendantScheduleEnabled" />
        <span>Usar horários de atendimento</span>
      </label>
      <p class="help-text">
        {{
          settings.attendantScheduleEnabled
            ? 'O começo de cada intervalo conta como disponível; o fim, como indisponível. Um horário que termina antes de começar continua no dia seguinte.'
            : 'A agenda está desligada; vale apenas a chave “Atendente disponível”.'
        }}
        Fuso: {{ settings.attendantTimeZone || 'America/Campo_Grande' }}.
      </p>
      <div v-if="scheduleComposerOpen" class="attendant-schedule-composer">
        <label class="label" for="attendantSchedulePrompt">Descreva os horários para a IA</label>
        <textarea
          id="attendantSchedulePrompt"
          v-model="schedulePrompt"
          class="field"
          rows="3"
          maxlength="1200"
          placeholder="Ex.: segunda das 07:00 às 12:00 e das 15:00 às 20:00; terça das 08:00 às 20:00. Demais dias fechados."
        ></textarea>
        <div class="attendant-schedule-composer-actions">
          <p class="help-text">A IA preenche a agenda abaixo. Revise antes de salvar.</p>
          <button
            class="btn"
            type="button"
            :disabled="generatingSchedule || busy"
            @click="generateAttendantSchedule"
          >
            <RefreshCw v-if="generatingSchedule" :size="16" class="spin" />
            <Sparkles v-else :size="16" />
            {{ generatingSchedule ? 'Gerando…' : 'Gerar horários' }}
          </button>
        </div>
      </div>
      <div v-if="settings.attendantScheduleEnabled" class="attendant-week">
        <div v-for="day in settings.attendantSchedule" :key="day.day" class="attendant-day">
          <div class="attendant-day-name">
            <strong>{{ attendantDayNames[day.day] }}</strong>
            <span v-if="!day.intervals.length">Sem atendimento</span>
          </div>
          <div class="attendant-day-slots">
            <div v-for="(slot, index) in day.intervals" :key="index" class="attendant-time-slot">
              <label :for="`attendant-start-${day.day}-${index}`">Das</label>
              <input
                :id="`attendant-start-${day.day}-${index}`"
                v-model="slot.start"
                type="time"
                class="field"
                required
              />
              <label :for="`attendant-end-${day.day}-${index}`">às</label>
              <input
                :id="`attendant-end-${day.day}-${index}`"
                v-model="slot.end"
                type="time"
                class="field"
                required
              />
              <button
                class="attendant-remove-slot"
                type="button"
                :aria-label="`Remover intervalo ${index + 1} de ${attendantDayNames[day.day]}`"
                @click="
                  day.intervals.splice(index, 1);
                  scheduleError = '';
                "
                title="Remover intervalo"
              >
                <Trash2 :size="16" />
              </button>
            </div>
          </div>
          <button
            class="attendant-add-slot"
            type="button"
            :disabled="day.intervals.length >= 4"
            :aria-label="`Adicionar intervalo em ${attendantDayNames[day.day]}`"
            @click="addAttendantInterval(day)"
          >
            <Plus :size="15" />
            Intervalo
          </button>
        </div>
      </div>
      <p v-if="scheduleError" class="message-generation-error" role="alert">
        {{ scheduleError }}
      </p>
    </div>
    <div>
      <div class="message-label-row">
        <label class="label" for="unavailableMessage">Mensagem de indisponibilidade</label>
        <button
          class="generate-message-button"
          type="button"
          aria-label="Gerar Mensagem de indisponibilidade com IA"
          title="Gerar com IA"
          :disabled="!!generatingMessage"
          @click="generateMessage('unavailableMessage')"
        >
          <RefreshCw v-if="generatingMessage === 'unavailableMessage'" :size="16" class="spin" />
          <Sparkles v-else :size="16" />
        </button>
      </div>
      <textarea
        id="unavailableMessage"
        class="field"
        v-model="settings.unavailableMessage"
        maxlength="1000"
      ></textarea>
      <p class="help-text">Enviada quando alguém pede atendimento e não há atendente disponível.</p>
      <p
        v-if="messageGenerationErrors.unavailableMessage"
        class="message-generation-error"
        role="alert"
      >
        {{ messageGenerationErrors.unavailableMessage }}
      </p>
    </div>
    <div>
      <label class="label">Resposta manual pelo celular</label>
      <select class="field" v-model="settings.manualPhoneBehavior">
        <option value="AUTO_TAKEOVER">Assumir automaticamente</option>
        <option value="KEEP_AI">Continuar com IA</option>
        <option value="TEMP_PAUSE">Pausar temporariamente</option>
      </select>
      <p class="help-text">
        Define o que acontece quando você responde diretamente pelo celular ou WhatsApp Web.
      </p>
    </div>
    <div v-if="settings.manualPhoneBehavior === 'TEMP_PAUSE'">
      <label class="label">Pausa (minutos)</label>
      <input
        class="field"
        type="number"
        min="1"
        max="1440"
        v-model.number="settings.temporaryPauseMinutes"
      />
      <p class="help-text">
        Durante a pausa, a IA não responde; a próxima mensagem após o prazo pode reativá-la.
      </p>
    </div>
  </div>
</template>

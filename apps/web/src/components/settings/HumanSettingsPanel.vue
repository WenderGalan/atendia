<script setup lang="ts">
import { RefreshCw, Sparkles, Hand } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  humanMessageFields,
  generatingMessage,
  messageGenerationErrors,
  error,
  settings,
  generateMessage,
} = useAppContext();
</script>

<template>
  <div v-if="settings" class="panel settings-card settings-human">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Hand :size="20" />
      Atendimento humano
    </h2>
    <div class="grid sm:grid-cols-2 gap-3">
      <div>
        <label class="label">Comandos para assumir</label>
        <textarea
          class="field"
          rows="3"
          :value="settings.commandAssume.join('\n')"
          @input="settings.commandAssume = ($event.target as HTMLTextAreaElement).value.split('\n')"
        ></textarea>
        <p class="help-text">
          Um comando por linha, por exemplo /assumir. No celular, envie como resposta a uma mensagem
          do cliente.
        </p>
      </div>
      <div>
        <label class="label">Comandos para encerrar</label>
        <textarea
          class="field"
          rows="3"
          :value="settings.commandClose.join('\n')"
          @input="settings.commandClose = ($event.target as HTMLTextAreaElement).value.split('\n')"
        ></textarea>
        <p class="help-text">Um comando por linha. Não repita comandos usados para assumir.</p>
      </div>
    </div>
    <div v-for="f in humanMessageFields" :key="f.key">
      <div class="message-label-row">
        <label class="label" :for="f.key">{{ f.label }}</label>
        <button
          class="generate-message-button"
          type="button"
          :aria-label="`Gerar ${f.label} com IA`"
          title="Gerar com IA"
          :disabled="!!generatingMessage"
          @click="generateMessage(f.key)"
        >
          <RefreshCw v-if="generatingMessage === f.key" :size="16" class="spin" />
          <Sparkles v-else :size="16" />
        </button>
      </div>
      <textarea
        :id="f.key"
        class="field"
        rows="2"
        v-model="settings[f.key]"
        maxlength="1000"
      ></textarea>
      <p class="help-text">{{ f.help }}</p>
      <p v-if="messageGenerationErrors[f.key]" class="message-generation-error" role="alert">
        {{ messageGenerationErrors[f.key] }}
      </p>
    </div>
    <div>
      <label class="label">Inatividade (1–168 horas)</label>
      <input
        class="field"
        type="number"
        min="1"
        max="168"
        v-model.number="settings.inactivityHours"
      />
      <p class="help-text">
        Após esse prazo sem resposta do cliente, enviamos um aviso; após mais um prazo igual,
        encerramos.
      </p>
    </div>
  </div>
</template>

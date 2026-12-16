<script setup lang="ts">
import { Sparkles, X, Mic, Square, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  SpeechRecognitionClass,
  dictationField,
  dictationStopping,
  dictationError,
  toggleDictation,
  error,
  busy,
  draftQuestion,
  draftNotes,
  draftModalOpen,
  draftQuestionInput,
  closeDraftModal,
  generateDraft,
} = useAppContext();
</script>

<template>
  <div
    v-if="draftModalOpen"
    class="draft-modal-backdrop"
    @click.self="closeDraftModal"
    @keydown.esc.stop="closeDraftModal"
  >
    <div
      class="panel draft-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-modal-title"
    >
      <div class="flex justify-between items-start gap-3">
        <div>
          <h2 id="draft-modal-title" class="font-extrabold text-xl flex items-center gap-2">
            <Sparkles :size="20" />
            Criar rascunho com IA
          </h2>
          <p class="text-sm text-slate-500 mt-2">
            Você pode enviar só a pergunta, só as informações ou os dois. A IA organiza o tópico e
            você revisa antes de salvar.
          </p>
        </div>
        <button
          class="icon-button"
          type="button"
          aria-label="Fechar"
          :disabled="busy"
          @click="closeDraftModal"
        >
          <X :size="20" />
        </button>
      </div>
      <form class="space-y-4 mt-5" @submit.prevent="generateDraft">
        <div>
          <label for="draft-question" class="label">Pergunta do cliente (opcional)</label>
          <div class="dictation-field">
            <textarea
              id="draft-question"
              ref="draftQuestionInput"
              class="field"
              rows="3"
              v-model="draftQuestion"
              maxlength="4000"
              placeholder="Ex.: quais são os horários de atendimento?"
            ></textarea>
            <button
              class="dictation-button"
              :class="{ recording: dictationField === 'question' }"
              type="button"
              :disabled="
                busy ||
                !SpeechRecognitionClass ||
                (!!dictationField && dictationField !== 'question') ||
                dictationStopping
              "
              :aria-label="
                dictationField === 'question'
                  ? 'Parar ditado da pergunta'
                  : 'Ditar pergunta do cliente'
              "
              :aria-pressed="dictationField === 'question'"
              :title="dictationField === 'question' ? 'Parar ditado' : 'Ditar pergunta'"
              @click="toggleDictation('question')"
            >
              <Square v-if="dictationField === 'question'" :size="17" />
              <Mic v-else :size="19" />
            </button>
          </div>
          <p class="help-text">
            Orienta o título, as perguntas alternativas e as palavras-chave. Os fatos confirmados
            vão no campo abaixo.
          </p>
        </div>
        <div>
          <label for="draft-notes" class="label">Informações ou notas verificadas</label>
          <div class="dictation-field">
            <textarea
              id="draft-notes"
              class="field"
              rows="6"
              v-model="draftNotes"
              maxlength="3000"
              placeholder="Ex.: atendemos de segunda a sexta, das 8h às 18h."
            ></textarea>
            <button
              class="dictation-button"
              :class="{ recording: dictationField === 'notes' }"
              type="button"
              :disabled="
                busy ||
                !SpeechRecognitionClass ||
                (!!dictationField && dictationField !== 'notes') ||
                dictationStopping
              "
              :aria-label="
                dictationField === 'notes'
                  ? 'Parar ditado das notas'
                  : 'Ditar informações ou notas verificadas'
              "
              :aria-pressed="dictationField === 'notes'"
              :title="dictationField === 'notes' ? 'Parar ditado' : 'Ditar notas'"
              @click="toggleDictation('notes')"
            >
              <Square v-if="dictationField === 'notes'" :size="17" />
              <Mic v-else :size="19" />
            </button>
          </div>
          <p class="help-text">
            Fale ou dite os fatos confirmados; a IA organiza o texto sem acrescentar informações.
            Preencha ao menos um dos campos.
          </p>
        </div>
        <p v-if="dictationField" class="help-text dictation-status" role="status">
          {{ dictationStopping ? 'Finalizando ditado…' : 'Ouvindo… Toque no quadrado para parar.' }}
        </p>
        <p v-else-if="!SpeechRecognitionClass" class="help-text">
          Ditado indisponível neste navegador. Você ainda pode digitar normalmente.
        </p>
        <p v-if="dictationError" class="message-generation-error" role="alert">
          {{ dictationError }}
        </p>
        <div class="knowledge-form-actions">
          <button class="btn btn-light" type="button" :disabled="busy" @click="closeDraftModal">
            <X :size="17" />
            Cancelar
          </button>
          <button
            class="btn"
            type="submit"
            :disabled="busy || !!dictationField || (!draftQuestion.trim() && !draftNotes.trim())"
            :aria-busy="busy"
          >
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Sparkles v-else :size="17" />
            {{ busy ? 'Gerando…' : 'Gerar rascunho' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

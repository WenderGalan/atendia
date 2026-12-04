<script setup lang="ts">
import { computed } from 'vue';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  LoaderCircle,
  MessageCircle,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  settings,
  session,
  conversationModalOpen,
  conversationSuggestions,
  conversationRun,
  conversationRunLoading,
  conversationStarting,
  conversationError,
  conversationFrom,
  conversationTo,
  conversationPeriodPreset,
  conversationView,
  validConversationPeriod,
  closeConversationModal,
  startConversationAnalysis,
  startNewConversationAnalysis,
  retryConversationAnalysis,
  setConversationPeriodPreset,
  markConversationPeriodCustom,
  removeSuggestion,
  reviewSuggestion,
} = useAppContext();

const phaseLabels: Record<string, string> = {
  queued: 'Aguardando início…',
  collecting: 'Lendo conversas do período…',
  analyzing: 'Analisando conversas com IA…',
  consolidating: 'Organizando os tópicos…',
  done: 'Concluído',
};

const periodOptions: { value: '7' | '30' | '90' | 'all'; label: string }[] = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
  { value: 'all', label: 'Todo o período' },
];

const progressPercent = computed(() => {
  const progress = conversationRun.value?.progress;
  if (!progress?.total) return 0;
  return Math.min(100, Math.round((progress.processed / progress.total) * 100));
});

const maxDate = computed(() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
});

function formatDate(value: string | null | undefined) {
  if (!value) return '';
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function formatPeriod(run: any) {
  return run?.from && run?.to ? `${formatDate(run.from)} a ${formatDate(run.to)}` : '';
}

function evidenceFor(item: any) {
  return item?.evidence?.length ? item.evidence : item?.source ? [item.source] : [];
}
</script>

<template>
  <div
    v-if="conversationModalOpen"
    class="draft-modal-backdrop"
    @click.self="closeConversationModal"
    @keydown.esc.stop="closeConversationModal"
  >
    <div
      class="panel draft-modal conversation-suggestions-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversation-modal-title"
    >
      <div class="flex justify-between items-start gap-3">
        <div>
          <h2 id="conversation-modal-title" class="font-extrabold text-xl flex items-center gap-2">
            <MessageCircle :size="20" />
            Tópicos das conversas
          </h2>
          <p class="text-sm text-slate-500 mt-2">
            Analisamos as conversas privadas do período e buscamos dúvidas que a conta respondeu com
            fatos úteis. A IA reescreve a pergunta e a resposta em um texto de FAQ revisável, em vez
            de copiar a conversa. A análise continua em segundo plano e você é avisado quando
            terminar.
          </p>
        </div>
        <button
          class="icon-button"
          type="button"
          aria-label="Fechar"
          @click="closeConversationModal"
        >
          <X :size="20" />
        </button>
      </div>

      <p v-if="conversationRunLoading" class="help-text mt-5" role="status">
        <LoaderCircle :size="17" class="spin" aria-hidden="true" />
        Carregando análise…
      </p>

      <template v-else-if="conversationView === 'setup'">
        <div class="mt-5">
          <span class="label">Período das conversas</span>
          <div class="conversation-period-options" role="group" aria-label="Períodos sugeridos">
            <button
              v-for="option in periodOptions"
              :key="option.value"
              type="button"
              class="conversation-count-option"
              :class="{ selected: conversationPeriodPreset === option.value }"
              :aria-pressed="conversationPeriodPreset === option.value"
              :disabled="conversationStarting"
              @click="setConversationPeriodPreset(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="conversation-period-fields">
            <label class="field-label">
              <span>De</span>
              <input
                v-model="conversationFrom"
                class="field"
                type="date"
                min="2000-01-01"
                :max="maxDate"
                :disabled="conversationStarting"
                @input="markConversationPeriodCustom"
              />
            </label>
            <label class="field-label">
              <span>Até</span>
              <input
                v-model="conversationTo"
                class="field"
                type="date"
                min="2000-01-01"
                :max="maxDate"
                :disabled="conversationStarting"
                @input="markConversationPeriodCustom"
              />
            </label>
          </div>
          <p class="help-text">
            Analisamos todas as conversas privadas com mensagens no período, até 1.000 conversas por
            execução. Períodos maiores podem demorar mais e consumir mais créditos da IA.
          </p>
          <p v-if="!validConversationPeriod" class="message-generation-error" role="alert">
            Informe um período válido, com a data inicial anterior à final e sem datas futuras.
          </p>
          <p v-if="session?.status !== 'WORKING'" class="help-text mt-2">
            Conecte o WhatsApp para analisar as conversas.
          </p>
          <p v-else-if="!settings?.aiConfigured" class="help-text mt-2">
            Configure a IA no servidor para analisar as conversas.
          </p>
          <div class="conversation-modal-actions">
            <button
              class="btn"
              type="button"
              :disabled="
                conversationStarting ||
                !validConversationPeriod ||
                session?.status !== 'WORKING' ||
                !settings?.aiConfigured
              "
              :aria-busy="conversationStarting"
              @click="startConversationAnalysis"
            >
              <LoaderCircle v-if="conversationStarting" :size="17" class="spin" />
              <Sparkles v-else :size="17" />
              {{ conversationStarting ? 'Iniciando…' : 'Iniciar análise' }}
            </button>
          </div>
        </div>
      </template>

      <template v-else-if="conversationView === 'progress'">
        <div class="conversation-progress mt-6" role="status" aria-live="polite">
          <div class="conversation-progress-heading">
            <LoaderCircle :size="20" class="spin" aria-hidden="true" />
            <strong>{{ phaseLabels[conversationRun?.progress.phase || 'queued'] }}</strong>
          </div>
          <div
            class="conversation-progress-track"
            role="progressbar"
            aria-label="Progresso da análise"
            :aria-valuenow="progressPercent"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span
              class="conversation-progress-bar"
              :class="{ indeterminate: !conversationRun?.progress.total }"
              :style="{ width: `${progressPercent}%` }"
            />
          </div>
          <p class="help-text mt-3">
            <template v-if="conversationRun?.progress.total">
              {{ conversationRun.progress.processed }} de
              {{ conversationRun.progress.total }}
              {{ conversationRun.progress.phase === 'collecting' ? 'conversas' : 'lotes' }}.
            </template>
            Você pode fechar esta janela; avisaremos quando a análise terminar.
          </p>
          <div class="conversation-modal-actions">
            <button class="btn btn-light" type="button" @click="closeConversationModal">
              <X :size="17" />
              Continuar em segundo plano
            </button>
          </div>
        </div>
      </template>

      <template v-else-if="conversationView === 'review'">
        <div class="conversation-review-summary mt-5" role="status">
          <span>
            <CheckCircle2 :size="16" aria-hidden="true" />
            {{ conversationSuggestions.length }}
            {{ conversationSuggestions.length === 1 ? 'tópico encontrado' : 'tópicos encontrados' }}
          </span>
          <span>{{ conversationRun?.stats.analyzedChats }} conversas analisadas</span>
          <span>{{ formatPeriod(conversationRun) }}</span>
        </div>
        <p v-if="conversationRun?.stats.truncated" class="conversation-warning" role="status">
          <AlertTriangle :size="16" aria-hidden="true" />
          Analisamos as conversas mais recentes do período. Reduza o intervalo para uma análise mais
          completa.
        </p>
        <p v-if="conversationRun?.stats.partial" class="conversation-warning" role="status">
          <AlertTriangle :size="16" aria-hidden="true" />
          A análise foi parcial. Tente novamente ou use um período menor.
        </p>
        <p v-if="conversationRun?.stats.failedChats" class="help-text" role="status">
          {{ conversationRun.stats.failedChats }} conversas não puderam ser lidas nesta execução.
        </p>
        <p v-if="!conversationSuggestions.length" class="help-text mt-5">
          Nenhum tópico com resposta clara foi encontrado no período. Tente um período maior ou
          revise se as conversas têm respostas factuais da conta.
        </p>
        <div v-if="conversationSuggestions.length" class="suggestion-list mt-5">
          <div
            v-for="(item, index) in conversationSuggestions"
            :key="item.source.chatId + '-' + item.title"
            class="suggestion-card"
          >
            <span class="text-xs text-teal-700 font-bold">
              {{ item.category || 'Outros' }} · {{ item.source.name }}
              <template v-if="item.occurrences > 1">
                · visto em {{ item.occurrences }} conversas
              </template>
            </span>
            <h3 class="font-bold mt-1">{{ item.title }}</h3>
            <p class="text-sm text-slate-600 mt-2">{{ item.answer }}</p>
            <details class="mt-3">
              <summary class="text-action text-sm">
                Ver trechos usados ({{ evidenceFor(item).length }})
              </summary>
              <div
                v-for="(evidence, evidenceIndex) in evidenceFor(item)"
                :key="evidence.chatId + '-' + evidenceIndex"
                class="suggestion-evidence"
              >
                <strong>{{ evidence.name }}</strong>
                <p class="text-sm mt-1">
                  <strong>Cliente:</strong>
                  {{ evidence.question }}
                </p>
                <p class="text-sm mt-1">
                  <strong>Conta:</strong>
                  {{ evidence.answer }}
                </p>
              </div>
            </details>
            <div class="suggestion-card-actions">
              <button class="btn btn-soft" type="button" @click="reviewSuggestion(item)">
                <Pencil :size="16" />
                Revisar tópico {{ index + 1 }}
              </button>
              <button
                class="text-action danger-link text-sm"
                type="button"
                @click="removeSuggestion(item)"
              >
                <Trash2 :size="15" />
                Remover
              </button>
            </div>
          </div>
        </div>
        <div class="conversation-modal-actions">
          <button class="btn btn-light" type="button" @click="startNewConversationAnalysis()">
            <RefreshCw :size="17" />
            Analisar outro período
          </button>
        </div>
      </template>

      <template v-else-if="conversationView === 'failed'">
        <div class="conversation-failure mt-6" role="alert">
          <p class="conversation-failure-title">
            <AlertTriangle :size="19" aria-hidden="true" />
            Não foi possível concluir a análise
          </p>
          <p class="help-text">{{ conversationRun?.error || conversationError }}</p>
        </div>
        <div class="conversation-modal-actions">
          <button class="btn btn-light" type="button" @click="startNewConversationAnalysis()">
            <CalendarDays :size="17" />
            Escolher outro período
          </button>
          <button class="btn" type="button" @click="retryConversationAnalysis">
            <RefreshCw :size="17" />
            Tentar novamente
          </button>
        </div>
      </template>

      <p
        v-if="conversationError && conversationView !== 'failed'"
        class="login-error mt-4"
        role="alert"
      >
        {{ conversationError }}
      </p>
    </div>
  </div>
</template>

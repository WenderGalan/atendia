<script setup lang="ts">
import { MessageCircle, Sparkles, X, Pencil, Trash2, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  login,
  error,
  selected,
  settings,
  session,
  conversationModalOpen,
  conversationSuggestions,
  conversationLoading,
  conversationError,
  conversationScanned,
  conversationWarning,
  conversationCount,
  conversationRequestedCount,
  conversationScannedCount,
  validConversationCount,
  closeConversationModal,
  analyzeConversations,
  removeSuggestion,
  reviewSuggestion,
} = useAppContext();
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
            Escolha quantas conversas privadas recentes deseja analisar. Trechos de texto serão
            enviados à IA para encontrar perguntas com respostas. Revise cada sugestão antes de
            salvar.
          </p>
        </div>
        <button
          class="icon-button"
          type="button"
          aria-label="Fechar"
          :disabled="conversationLoading"
          @click="closeConversationModal"
        >
          <X :size="20" />
        </button>
      </div>
      <div class="mt-5">
        <label for="conversation-count" class="label">Quantidade de conversas</label>
        <input
          id="conversation-count"
          v-model.number="conversationCount"
          class="field"
          type="number"
          min="1"
          max="100"
          step="1"
          inputmode="numeric"
          :disabled="conversationLoading"
        />
        <div class="conversation-count-options" role="group" aria-label="Quantidades sugeridas">
          <button
            v-for="count in [20, 40, 60, 80, 100]"
            :key="count"
            type="button"
            class="conversation-count-option"
            :class="{ selected: Number(conversationCount) === count }"
            :aria-pressed="Number(conversationCount) === count"
            :disabled="conversationLoading"
            @click="conversationCount = count"
          >
            {{ count }}
          </button>
        </div>
        <p class="help-text">
          De 1 a 100 conversas. Quantidades maiores podem demorar mais e usar mais chamadas da IA.
        </p>
        <p v-if="!validConversationCount" class="message-generation-error" role="alert">
          Informe um número inteiro de 1 a 100.
        </p>
        <div class="flex justify-end mt-4">
          <button
            class="btn"
            type="button"
            :disabled="
              conversationLoading ||
              !validConversationCount ||
              session?.status !== 'WORKING' ||
              !settings?.aiConfigured
            "
            :aria-busy="conversationLoading"
            @click="analyzeConversations"
          >
            <LoaderCircle v-if="conversationLoading" :size="17" class="spin" />
            <Sparkles v-else :size="17" />
            {{
              conversationLoading
                ? 'Analisando conversas…'
                : conversationScanned
                  ? 'Analisar novamente'
                  : `Analisar ${conversationCount} ${Number(conversationCount) === 1 ? 'conversa' : 'conversas'}`
            }}
          </button>
        </div>
        <p v-if="session?.status !== 'WORKING'" class="help-text mt-2">
          Conecte o WhatsApp para analisar as conversas.
        </p>
        <p v-else-if="!settings?.aiConfigured" class="help-text mt-2">
          Configure a IA no servidor para analisar as conversas.
        </p>
      </div>
      <p v-if="conversationScanned" class="help-text mt-4" role="status">
        Conversas consultadas: {{ conversationScannedCount }} de
        {{ conversationRequestedCount }} solicitadas.
      </p>
      <p v-if="conversationError" class="login-error mt-4" role="alert">
        {{ conversationError }}
      </p>
      <p v-if="conversationWarning" class="help-text mt-4" role="status">
        {{ conversationWarning }}
      </p>
      <p v-if="conversationScanned && !conversationSuggestions.length" class="help-text mt-5">
        Nenhum tópico com resposta clara foi encontrado nas conversas analisadas.
      </p>
      <div v-if="conversationSuggestions.length" class="suggestion-list mt-5">
        <div
          v-for="(item, index) in conversationSuggestions"
          :key="item.source.chatId + '-' + item.title"
          class="suggestion-card"
        >
          <span class="text-xs text-teal-700 font-bold">
            {{ item.category || 'Outros' }} · {{ item.source.name }}
          </span>
          <h3 class="font-bold mt-1">{{ item.title }}</h3>
          <p class="text-sm text-slate-600 mt-2">{{ item.answer }}</p>
          <details class="mt-3">
            <summary class="text-action text-sm">Ver trechos da conversa</summary>
            <p class="text-sm mt-2">
              <strong>Cliente:</strong>
              {{ item.source.question }}
            </p>
            <p class="text-sm mt-1">
              <strong>Conta:</strong>
              {{ item.source.answer }}
            </p>
          </details>
          <div class="suggestion-card-actions">
            <button
              class="text-action danger-link text-sm"
              type="button"
              @click="removeSuggestion(item)"
            >
              <Trash2 :size="15" />
              Remover
            </button>
            <button class="btn btn-soft" type="button" @click="reviewSuggestion(item)">
              <Pencil :size="16" />
              Revisar tópico {{ index + 1 }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

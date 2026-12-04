<script setup lang="ts">
import {
  MessageCircle,
  Search,
  Sparkles,
  Plus,
  Check,
  X,
  Pencil,
  Trash2,
  LoaderCircle,
  ChevronRight,
  Mic,
  Square,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import CategoryPicker from '@/components/knowledge/CategoryPicker.vue';
import DraftModal from '@/components/knowledge/DraftModal.vue';
import ConversationSuggestionsModal from '@/components/knowledge/ConversationSuggestionsModal.vue';
const {
  busy,
  filter,
  topics,
  topicsLoading,
  topicForm,
  knowledgeSearch,
  knowledgeCategory,
  knowledgeEnabled,
  topicTitleInput,
  selectedSuggestion,
  categories,
  createTopicCategory,
  scheduleKnowledgeSearch,
  loadTopics,
  newTopic,
  editTopic,
  openDraftModal,
  saveTopic,
  deleteTopic,
  openConversationModal,
  conversationRunActive,
  cancelTopic,
  SpeechRecognitionClass,
  dictationField,
  dictationStopping,
  dictationError,
  toggleDictation,
  improvingTopicAnswer,
  topicAnswerImprovementError,
  improveTopicAnswer,
} = useAppContext();
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="knowledge-heading mb-7">
        <div class="knowledge-heading-actions">
          <button
            class="btn btn-soft"
            type="button"
            aria-label="Criar rascunho com IA"
            @click="openDraftModal()"
          >
            <Sparkles :size="18" aria-hidden="true" />
            <span class="knowledge-action-full">Criar rascunho com IA</span>
            <span class="knowledge-action-short">Rascunho</span>
          </button>
          <button
            class="btn btn-soft"
            type="button"
            aria-label="Sugerir pelas conversas"
            :disabled="!!topicForm"
            @click="openConversationModal"
          >
            <MessageCircle :size="18" aria-hidden="true" />
            <span class="knowledge-action-full">Sugerir pelas conversas</span>
            <span class="knowledge-action-short">Sugerir</span>
          </button>
          <button class="btn" type="button" aria-label="Novo tópico" @click="newTopic">
            <Plus :size="18" aria-hidden="true" />
            <span>Novo tópico</span>
          </button>
        </div>
      </div>
      <div v-if="conversationRunActive" class="panel knowledge-analysis-banner">
        <span class="knowledge-analysis-icon" aria-hidden="true">
          <LoaderCircle :size="18" class="spin" />
        </span>
        <span class="knowledge-analysis-copy" role="status">
          <strong>Analisando conversas</strong>
          <small>Você será avisado quando os tópicos estiverem prontos para revisar.</small>
        </span>
        <button
          class="btn btn-soft btn-sm knowledge-analysis-action"
          type="button"
          @click="openConversationModal"
        >
          <ChevronRight :size="15" aria-hidden="true" />
          Acompanhar
        </button>
      </div>
      <div v-if="!topicForm">
        <div class="relative mb-4">
          <Search :size="18" class="absolute top-3 left-3 text-slate-400" />
          <input
            class="field with-icon"
            placeholder="Buscar tópicos"
            v-model="knowledgeSearch"
            @input="scheduleKnowledgeSearch"
          />
          <LoaderCircle
            v-if="topicsLoading"
            :size="18"
            class="spin search-loading"
            aria-label="Carregando tópicos"
          />
        </div>
        <div class="knowledge-filters mb-4">
          <select
            class="field"
            v-model="knowledgeCategory"
            aria-label="Filtrar categoria"
            :disabled="topicsLoading"
            @change="loadTopics"
          >
            <option value="">Todas as categorias</option>
            <option v-for="category in categories" :key="category" :value="category">
              {{ category }}
            </option>
          </select>
          <select
            class="field"
            v-model="knowledgeEnabled"
            aria-label="Filtrar estado"
            :disabled="topicsLoading"
            @change="loadTopics"
          >
            <option value="">Todos</option>
            <option value="true">Ativos</option>
            <option value="false">Pausados</option>
          </select>
        </div>
        <p v-if="topicsLoading && !topics.length" class="panel p-8 text-slate-500" role="status">
          Carregando tópicos…
        </p>
        <div v-for="t in topics" :key="t._id" class="panel p-5 mb-3">
          <div class="flex justify-between gap-3">
            <div>
              <span
                v-if="t.source === 'additional_instructions'"
                class="text-xs text-teal-700 font-bold"
              >
                Automático · Instruções adicionais
              </span>
              <div v-else class="topic-category-list">
                <span v-for="category in t.categories || []" :key="category" class="category-chip">
                  {{ category }}
                </span>
                <span v-if="!t.categories?.length" class="text-xs text-teal-700 font-bold">
                  Sem categoria
                </span>
              </div>
              <h3 class="font-bold text-lg mt-1">{{ t.title }}</h3>
            </div>
            <span class="text-xs" :class="t.enabled ? 'text-teal-700' : 'text-slate-400'">
              {{ t.enabled ? 'Ativo' : 'Pausado' }}
            </span>
          </div>
          <p class="text-sm text-slate-600 mt-2 line-clamp-2">{{ t.answer }}</p>
          <p v-if="t.source === 'additional_instructions'" class="help-text mt-3">
            Este tópico acompanha as Instruções adicionais nas Configurações.
          </p>
          <div v-else class="knowledge-item-actions">
            <button
              class="btn btn-soft btn-sm"
              type="button"
              :disabled="busy"
              aria-label="Editar tópico"
              @click="editTopic(t)"
            >
              <Pencil :size="15" />
              Editar
            </button>
            <button
              class="btn btn-danger btn-sm"
              type="button"
              :disabled="busy"
              aria-label="Excluir tópico"
              @click="deleteTopic(t)"
            >
              <Trash2 :size="15" />
              Excluir
            </button>
          </div>
        </div>
        <p v-if="!topics.length && !topicsLoading" class="panel p-8 text-slate-500">
          Ainda não há tópicos. Crie o primeiro com informações confirmadas.
        </p>
      </div>
      <form v-else class="panel knowledge-form p-5 lg:p-7 space-y-4" @submit.prevent="saveTopic">
        <div>
          <h2 class="font-extrabold text-xl">
            {{ topicForm._id ? 'Editar tópico' : 'Novo tópico' }}
          </h2>
          <p class="help-text">
            Revise as informações antes de salvar. A IA usa apenas tópicos ativos nas respostas.
          </p>
        </div>
        <div v-if="selectedSuggestion" class="suggestion-source">
          <b>Trechos da conversa: {{ selectedSuggestion.source.name }}</b>
          <p v-if="selectedSuggestion.occurrences > 1">
            Este tópico apareceu em {{ selectedSuggestion.occurrences }} conversas.
          </p>
          <p>
            <strong>Cliente:</strong>
            {{ selectedSuggestion.source.question }}
          </p>
          <p>
            <strong>Conta:</strong>
            {{ selectedSuggestion.source.answer }}
          </p>
          <small>
            Confirme os fatos antes de ativar este tópico. A resposta da conta pode ter sido enviada
            pela automação.
          </small>
        </div>
        <div>
          <label for="topic-title" class="label">Título</label>
          <input
            id="topic-title"
            ref="topicTitleInput"
            class="field"
            v-model="topicForm.title"
            required
            maxlength="120"
          />
        </div>
        <div>
          <label for="topic-categories" class="label">Categorias</label>
          <CategoryPicker
            input-id="topic-categories"
            v-model="topicForm.categories"
            :options="categories"
            :disabled="busy"
            :max="8"
            @create="createTopicCategory"
          />
          <p class="help-text">
            Digite uma categoria nova e pressione Enter para criá-la, ou selecione as que já
            existem. Você pode escolher mais de uma, até 8 por tópico.
          </p>
        </div>
        <div>
          <label for="topic-questions" class="label">Perguntas alternativas (uma por linha)</label>
          <textarea
            id="topic-questions"
            class="field"
            rows="3"
            :value="topicForm.alternativeQuestions.join('\n')"
            @input="
              topicForm.alternativeQuestions = ($event.target as HTMLTextAreaElement).value
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean)
            "
          ></textarea>
        </div>
        <div>
          <label for="topic-keywords" class="label">Palavras-chave (separadas por vírgula)</label>
          <input
            id="topic-keywords"
            class="field"
            :value="topicForm.keywords.join(', ')"
            @input="
              topicForm.keywords = ($event.target as HTMLInputElement).value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
            "
          />
        </div>
        <div>
          <div class="message-label-row">
            <label for="topic-answer" class="label">Informações verificadas</label>
            <button
              class="generate-message-button"
              type="button"
              :disabled="
                improvingTopicAnswer || busy || !!dictationField || !topicForm.answer?.trim()
              "
              :aria-busy="improvingTopicAnswer"
              aria-label="Melhorar informações verificadas com IA"
              title="Melhorar com IA"
              @click="improveTopicAnswer"
            >
              <LoaderCircle v-if="improvingTopicAnswer" :size="16" class="spin" />
              <Sparkles v-else :size="16" />
            </button>
          </div>
          <div class="dictation-field">
            <textarea
              id="topic-answer"
              class="field"
              rows="7"
              v-model="topicForm.answer"
              maxlength="6000"
              required
            ></textarea>
            <button
              class="dictation-button"
              :class="{ recording: dictationField === 'answer' }"
              type="button"
              :disabled="
                busy ||
                improvingTopicAnswer ||
                !SpeechRecognitionClass ||
                (!!dictationField && dictationField !== 'answer') ||
                dictationStopping
              "
              :aria-label="
                dictationField === 'answer'
                  ? 'Parar ditado das informações verificadas'
                  : 'Ditar informações verificadas'
              "
              :aria-pressed="dictationField === 'answer'"
              :title="
                dictationField === 'answer' ? 'Parar ditado' : 'Ditar informações verificadas'
              "
              @click="toggleDictation('answer')"
            >
              <Square v-if="dictationField === 'answer'" :size="17" />
              <Mic v-else :size="19" />
            </button>
          </div>
          <p v-if="dictationField === 'answer'" class="help-text dictation-status" role="status">
            {{
              dictationStopping ? 'Finalizando ditado…' : 'Ouvindo… Toque no quadrado para parar.'
            }}
          </p>
          <p v-else-if="!SpeechRecognitionClass" class="help-text">
            Ditado indisponível neste navegador. Você ainda pode digitar normalmente.
          </p>
          <p v-if="dictationError" class="message-generation-error" role="alert">
            {{ dictationError }}
          </p>
          <p v-if="topicAnswerImprovementError" class="message-generation-error" role="alert">
            {{ topicAnswerImprovementError }}
          </p>
          <p class="help-text">
            Registre os fatos e condições confirmados. A IA vai usar este conteúdo para responder à
            pergunta específica do cliente, sem copiar o texto como mensagem pronta.
          </p>
        </div>
        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" v-model="topicForm.enabled" />
          Ativo
        </label>
        <div class="knowledge-form-actions">
          <button class="btn btn-light" type="button" @click="cancelTopic">
            <X :size="17" />
            Cancelar
          </button>
          <button class="btn" type="submit" :disabled="busy" :aria-busy="busy">
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Check v-else :size="17" />
            {{ busy ? 'Salvando…' : 'Salvar tópico' }}
          </button>
        </div>
      </form>
    </div>
    <DraftModal />
    <ConversationSuggestionsModal />
  </section>
</template>

<script setup lang="ts">
import {
  MessageCircle,
  MessageSquareText,
  Send,
  ArrowLeft,
  UserRound,
  RefreshCw,
  Sparkles,
  Plus,
  History,
  Trash2,
  Hand,
  CheckCircle2,
  ImagePlus,
  LoaderCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { quickReplies } from '@/constants/quickReplies';
import ConversationStateDialog from '@/components/inbox/ConversationStateDialog.vue';
const {
  composerInput,
  error,
  busy,
  selected,
  messages,
  messagesLoading,
  messagesViewport,
  editor,
  filter,
  msgCursor,
  simulation,
  simulationRole,
  simulationImage,
  simulationImageInput,
  chooseSimulationImage,
  clearSimulationImage,
  simulationNeedsRetry,
  loadMessages,
  onComposerKeydown,
  send,
  changeSimulationState,
  retrySimulation,
  clearSimulation,
  requestStateChange,
  suggestReply,
  fromMessage,
  sortedMessages,
  conversationStatus,
  stamp,
  avatarSrc,
  avatarInitials,
  avatarTone,
  markPictureFailed,
} = useAppContext();
</script>

<template>
  <div
    class="chat-area flex flex-col min-h-0"
    :class="{ closed: !selected }"
    style="background: #f3f7f6"
  >
    <template v-if="selected">
      <div class="conversation-header bg-white border-b px-5 py-4 flex items-center gap-3">
        <button class="mobile-back" @click="selected = null"><ArrowLeft :size="20" /></button>
        <span class="chat-avatar chat-avatar-small" :class="'tone-' + avatarTone(selected)">
          <img
            v-if="avatarSrc(selected)"
            :src="avatarSrc(selected)"
            :alt="
              'Foto de ' + (selected.name || selected.pushname || selected.chatId.split('@')[0])
            "
            referrerpolicy="no-referrer"
            @error="markPictureFailed(selected.picture!)"
          />
          <span v-else-if="avatarInitials(selected)" aria-hidden="true">
            {{ avatarInitials(selected) }}
          </span>
          <UserRound v-else :size="18" aria-hidden="true" />
        </span>
        <div class="conversation-heading">
          <b class="block truncate">
            {{ selected.name || selected.pushname || selected.chatId.split('@')[0] }}
          </b>
          <span
            class="conversation-status"
            :class="'state-' + selected.conversation.state.toLowerCase()"
            :title="selected.conversation.handoffReason || undefined"
          >
            {{
              selected.simulation
                ? 'Teste local · ' +
                  (simulation?.state === 'WAITING_HUMAN'
                    ? 'Aguardando atendente'
                    : simulation?.state === 'HUMAN'
                      ? 'Atendimento humano'
                      : 'IA ativa')
                : conversationStatus(selected)
            }}
          </span>
          <span
            v-if="
              selected.conversation.state === 'WAITING_HUMAN' && selected.conversation.handoffReason
            "
            class="conversation-reason"
            :title="selected.conversation.handoffReason"
          >
            {{ selected.conversation.handoffReason }}
          </span>
        </div>
        <button
          v-if="selected.simulation && simulation?.state === 'WAITING_HUMAN'"
          class="btn conversation-action"
          :disabled="busy"
          aria-label="Assumir simulação"
          title="Assumir simulação"
          @click="changeSimulationState('assume')"
        >
          <Hand :size="17" />
          <span class="action-label">Assumir</span>
        </button>
        <button
          v-if="selected.simulation && simulation?.state === 'HUMAN'"
          class="btn conversation-action"
          :disabled="busy"
          aria-label="Encerrar atendimento simulado"
          title="Encerrar atendimento simulado"
          @click="changeSimulationState('close')"
        >
          <CheckCircle2 :size="17" />
          <span class="action-label">Encerrar</span>
        </button>
        <button
          v-if="selected.simulation"
          class="btn btn-soft conversation-action"
          :disabled="busy"
          aria-label="Limpar simulação"
          title="Limpar simulação"
          @click="clearSimulation"
        >
          <Trash2 :size="17" />
          <span class="action-label">Limpar</span>
        </button>
        <button
          v-if="!selected.simulation && selected.conversation.state !== 'HUMAN'"
          class="btn conversation-action"
          :disabled="busy"
          aria-label="Assumir atendimento"
          title="Assumir atendimento"
          @click="requestStateChange('takeover')"
        >
          <Hand :size="17" />
          <span class="action-label">Assumir</span>
          <span class="action-tooltip" aria-hidden="true">Assumir atendimento</span>
        </button>
        <button
          v-else-if="!selected.simulation"
          class="btn btn-soft conversation-action"
          :disabled="busy"
          aria-label="Encerrar atendimento"
          title="Encerrar atendimento"
          @click="requestStateChange('close')"
        >
          <CheckCircle2 :size="17" />
          <span class="action-label">Encerrar</span>
          <span class="action-tooltip" aria-hidden="true">Encerrar atendimento</span>
        </button>
      </div>
      <div ref="messagesViewport" class="messages-viewport flex-1 overflow-auto p-5 space-y-3">
        <div v-if="!selected.simulation && msgCursor !== null" class="flex justify-center">
          <button
            class="text-action"
            type="button"
            :disabled="messagesLoading"
            @click="loadMessages(true)"
          >
            <LoaderCircle v-if="messagesLoading" :size="15" class="spin" />
            <History v-else :size="15" />
            {{ messagesLoading ? 'Carregando mensagens…' : 'Carregar mensagens anteriores' }}
          </button>
        </div>
        <p v-if="messagesLoading && !sortedMessages.length" class="messages-loading" role="status">
          <LoaderCircle :size="18" class="spin" aria-hidden="true" />
          Carregando conversa…
        </p>
        <div
          v-for="m in sortedMessages"
          :key="m.id"
          class="flex"
          :class="m.fromMe ? 'justify-end' : 'justify-start'"
        >
          <div class="message" :class="m.fromMe ? 'out' : 'in'">
            <p class="text-sm">
              {{ m.body || (m.hasMedia ? '[Mídia]' : '[Mensagem sem texto]') }}
            </p>
            <div class="message-actions flex justify-between items-center gap-4 mt-2">
              <button
                v-if="!selected.simulation && !m.fromMe"
                class="text-action text-[11px]"
                type="button"
                :disabled="busy"
                @click="suggestReply(m)"
              >
                <Sparkles :size="13" />
                Sugerir resposta
              </button>
              <button
                v-if="!selected.simulation && !m.fromMe"
                class="text-action text-[11px]"
                @click="fromMessage(m)"
              >
                <Plus :size="13" />
                Criar tópico
              </button>
              <span v-if="selected.simulation && m.action" class="text-[10px] text-slate-400">
                {{
                  m.action === 'customer'
                    ? 'Cliente'
                    : m.action === 'handoff'
                      ? 'Encaminhamento'
                      : m.action === 'clarify'
                        ? 'Esclarecimento'
                        : m.action === 'attendant'
                          ? 'Atendente'
                          : m.action === 'assume'
                            ? 'Atendimento assumido'
                            : m.action === 'close'
                              ? 'Atendimento encerrado'
                              : 'IA'
                }}
              </span>
              <span class="text-[10px] text-slate-400">{{ stamp(m.timestamp) }}</span>
            </div>
            <p
              v-if="selected.simulation && m.action === 'handoff' && m.reason"
              class="text-[11px] text-slate-500 mt-1"
            >
              Motivo: {{ m.reason }}
            </p>
          </div>
        </div>
      </div>
      <div class="bg-white border-t p-4">
        <p v-if="selected.simulation" class="help-text mb-3">
          {{
            simulation?.state === 'WAITING_HUMAN'
              ? 'Assuma a simulação para responder como atendente.'
              : simulation?.state === 'HUMAN'
                ? 'Escolha o papel antes de enviar. Nada será enviado ao WhatsApp.'
                : 'Escreva como cliente. A resposta usa a IA e a base de conhecimento atuais; nada será enviado ao WhatsApp.'
          }}
        </p>
        <div
          v-if="selected.simulation && simulation?.state === 'HUMAN'"
          class="flex gap-2 mb-3"
          role="group"
          aria-label="Papel na simulação"
        >
          <button
            class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
            :class="
              simulationRole === 'customer'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 text-slate-500'
            "
            @click="simulationRole = 'customer'"
          >
            Cliente
          </button>
          <button
            class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
            :class="
              simulationRole === 'attendant'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 text-slate-500'
            "
            @click="simulationRole = 'attendant'"
          >
            Atendente
          </button>
        </div>
        <button
          v-if="selected.simulation && simulationNeedsRetry"
          class="btn btn-soft mb-3"
          type="button"
          :disabled="busy"
          :aria-busy="busy"
          @click="retrySimulation"
        >
          <LoaderCircle v-if="busy" :size="16" class="spin" />
          <RefreshCw v-else :size="16" />
          {{ busy ? 'Tentando…' : 'Tentar resposta novamente' }}
        </button>
        <div v-if="!selected.simulation" class="flex gap-2 overflow-x-auto pb-3">
          <button
            v-for="(reply, i) in quickReplies"
            :key="i"
            class="quick-reply shrink-0 text-xs rounded-full bg-slate-100 text-slate-600 px-3 py-2"
            @click="editor = reply"
          >
            <MessageSquareText :size="14" />
            {{ reply.slice(0, 42) }}{{ reply.length > 42 ? '…' : '' }}
          </button>
        </div>
        <div
          v-if="selected.simulation && simulationImage"
          class="help-text mb-2 flex items-center gap-2"
        >
          <ImagePlus :size="16" />
          {{ simulationImage.name }}
          <button type="button" class="text-teal-700 underline" @click="clearSimulationImage">
            Remover
          </button>
        </div>
        <div class="flex gap-3 items-end">
          <input
            v-if="selected.simulation"
            ref="simulationImageInput"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            class="sr-only"
            @change="chooseSimulationImage"
          />
          <button
            v-if="selected.simulation && simulation?.state === 'AI'"
            type="button"
            class="btn btn-soft h-11"
            :disabled="busy"
            aria-label="Anexar imagem à simulação"
            title="Anexar imagem à simulação"
            @click="simulationImageInput?.click()"
          >
            <ImagePlus :size="18" />
          </button>
          <textarea
            ref="composerInput"
            v-model="editor"
            class="field resize-none"
            rows="2"
            :placeholder="
              selected.simulation
                ? simulationRole === 'attendant'
                  ? 'Responder como atendente'
                  : 'Digite uma mensagem como cliente'
                : 'Escreva sua mensagem'
            "
            :disabled="selected.simulation && simulation?.state === 'WAITING_HUMAN'"
            @keydown="onComposerKeydown"
          ></textarea>
          <button
            class="btn h-11"
            type="button"
            :disabled="
              busy ||
              (!editor.trim() && !(selected.simulation && simulationImage)) ||
              (selected.simulation && simulation?.state === 'WAITING_HUMAN')
            "
            :aria-busy="busy"
            aria-label="Enviar mensagem"
            @click="send"
          >
            <LoaderCircle v-if="busy" :size="18" class="spin" />
            <Send v-else :size="18" />
          </button>
        </div>
      </div>
    </template>
    <div v-else class="hidden lg:flex flex-1 items-center justify-center text-center">
      <div>
        <div
          class="w-16 h-16 rounded-2xl bg-teal-100 text-teal-700 mx-auto grid place-items-center mb-5"
        >
          <MessageCircle :size="30" />
        </div>
        <h2 class="text-xl font-bold">Selecione uma conversa</h2>
        <p class="text-slate-500 mt-2">As mensagens serão consultadas no WhatsApp.</p>
      </div>
    </div>
    <ConversationStateDialog />
  </div>
</template>

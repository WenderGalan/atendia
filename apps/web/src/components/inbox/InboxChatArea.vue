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
  ImagePlus,
  LoaderCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { quickReplies } from '@/constants/quickReplies';
import ConversationStateDialog from '@/components/inbox/ConversationStateDialog.vue';
import OrderBanner from '@/components/inbox/OrderBanner.vue';
import ConversationActions from '@/components/inbox/ConversationActions.vue';
const {
  composerInput,
  error,
  busy,
  selected,
  messages,
  resolvingMessageId,
  messagesLoading,
  messagesViewport,
  editor,
  filter,
  settings,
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
  retrySimulation,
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

function simulationActionLabel(action?: string) {
  switch (action) {
    case 'customer':
      return 'Cliente';
    case 'handoff':
      return 'Encaminhamento';
    case 'clarify':
      return 'Esclarecimento';
    case 'attendant':
      return 'Atendente';
    case 'assume':
      return 'Atendimento assumido';
    case 'close':
      return 'Atendimento encerrado';
    case 'order':
      return 'Pedido';
    case 'order-confirmed':
      return 'Pedido confirmado';
    case 'order-canceled':
      return 'Pedido cancelado';
    case 'payment-confirmed':
      return 'Pagamento confirmado';
    default:
      return 'IA';
  }
}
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
        <ConversationActions
          :simulation="!!selected.simulation"
          :conversation-state="selected.conversation.state"
          :simulation-state="simulation?.state"
          :busy="busy"
        />
      </div>
      <p
        v-if="selected.conversation.handoffReason === 'Mídia não suportada'"
        class="help-text handoff-media-help"
      >
        A IA não lê esse formato de mídia. Assuma a conversa, veja o arquivo no WhatsApp e responda;
        se preferir, peça ao cliente para enviar texto, áudio ou foto.
      </p>
      <OrderBanner
        v-if="!selected.simulation && selected.conversation.order && settings?.ordersEnabled"
        :order="selected.conversation.order"
      />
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
                :disabled="busy || !!resolvingMessageId"
                @click="suggestReply(m)"
              >
                <Sparkles :size="13" />
                Sugerir resposta
              </button>
              <button
                v-if="!selected.simulation && !m.fromMe"
                class="text-action text-[11px]"
                type="button"
                :disabled="busy || !!resolvingMessageId"
                :aria-busy="resolvingMessageId === m.id"
                @click="fromMessage(m)"
              >
                <LoaderCircle v-if="resolvingMessageId === m.id" :size="13" class="spin" />
                <Plus v-else :size="13" />
                {{ resolvingMessageId === m.id ? 'Lendo mídia…' : 'Criar tópico' }}
              </button>
              <span v-if="selected.simulation && m.action" class="text-[10px] text-slate-400">
                {{ simulationActionLabel(m.action) }}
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

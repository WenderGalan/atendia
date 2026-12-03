<script setup lang="ts">
import {
  Search,
  UserRound,
  Sparkles,
  ChevronDown,
  BellRing,
  ListFilter,
  LoaderCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  error,
  selected,
  search,
  filter,
  cursor,
  chatsLoading,
  simulation,
  visibleChats,
  scheduleChatSearch,
  load,
  loadChats,
  selectChat,
  stateLabel,
  stamp,
  avatarSrc,
  avatarInitials,
  avatarTone,
  markPictureFailed,
} = useAppContext();
</script>

<template>
  <div
    class="chat-list bg-white border-r border-slate-200 flex flex-col min-h-0"
    :class="{ closed: !!selected }"
  >
    <div class="p-5 border-b">
      <h1 class="text-2xl font-extrabold mb-4 lg:hidden">Conversas</h1>
      <div class="relative">
        <Search :size="17" class="absolute left-3 top-3 text-slate-400" />
        <input
          class="field with-icon"
          placeholder="Buscar nome ou número"
          v-model="search"
          @input="scheduleChatSearch"
        />
        <LoaderCircle
          v-if="chatsLoading"
          :size="17"
          class="spin chat-list-loading"
          aria-label="Carregando conversas"
        />
      </div>
      <div class="flex flex-wrap gap-2 mt-3">
        <button
          v-for="f in [
            { v: '', t: 'Todas' },
            { v: 'AI', t: 'IA' },
            { v: 'WAITING_HUMAN', t: 'Solicitou' },
            { v: 'HUMAN', t: 'Humano' },
          ]"
          :key="f.v"
          class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
          :class="filter === f.v ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'"
          :disabled="chatsLoading"
          @click="
            filter = f.v;
            loadChats();
          "
        >
          <ListFilter v-if="!f.v" :size="14" />
          <Sparkles v-else-if="f.v === 'AI'" :size="14" />
          <BellRing v-else-if="f.v === 'WAITING_HUMAN'" :size="14" />
          <UserRound v-else :size="14" />
          {{ f.t }}
        </button>
      </div>
    </div>
    <div class="overflow-auto flex-1">
      <button
        v-for="c in visibleChats"
        :key="c.chatId"
        class="chat-row"
        :class="{ active: selected?.chatId === c.chatId }"
        @click="selectChat(c)"
      >
        <span class="chat-avatar" :class="'tone-' + avatarTone(c)">
          <img
            v-if="avatarSrc(c)"
            :src="avatarSrc(c)"
            :alt="'Foto de ' + (c.name || c.pushname || c.chatId.split('@')[0])"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            @error="markPictureFailed(c.picture!)"
          />
          <span v-else-if="avatarInitials(c)" aria-hidden="true">
            {{ avatarInitials(c) }}
          </span>
          <UserRound v-else :size="20" aria-hidden="true" />
        </span>
        <span class="chat-row-content">
          <span class="chat-row-heading">
            <b class="truncate">{{ c.name || c.pushname || c.chatId.split('@')[0] }}</b>
            <span class="text-xs text-slate-400">{{ stamp(c.lastMessage?.timestamp) }}</span>
          </span>
          <span class="chat-row-preview">{{ c.lastMessage?.body || 'Abra a conversa' }}</span>
          <span class="chat-row-state">
            {{
              c.simulation
                ? 'Teste local · ' + stateLabel(c.conversation.state)
                : stateLabel(c.conversation.state)
            }}
          </span>
        </span>
      </button>
      <p
        v-if="chatsLoading && !visibleChats.length"
        class="p-5 text-sm text-slate-500"
        role="status"
      >
        Carregando conversas…
      </p>
      <p v-else-if="!visibleChats.length" class="p-5 text-sm text-slate-500">
        Nenhuma conversa encontrada. Conecte o WhatsApp nas configurações.
      </p>
      <button
        v-if="cursor !== null"
        class="load-more"
        type="button"
        :disabled="chatsLoading"
        @click="loadChats(true)"
      >
        <LoaderCircle v-if="chatsLoading" :size="16" class="spin" />
        <ChevronDown v-else :size="16" />
        {{ chatsLoading ? 'Carregando…' : 'Carregar mais' }}
      </button>
    </div>
  </div>
</template>

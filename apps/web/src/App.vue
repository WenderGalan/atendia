<script setup lang="ts">
import {
  House,
  MessageCircle,
  BookOpen,
  Tags,
  Settings as SettingsIcon,
  LogOut,
  UserRound,
  Menu,
  X,
  CheckCircle2,
  TriangleAlert,
  Info,
  LoaderCircle,
} from 'lucide-vue-next';
import { provide } from 'vue';
import { useAppController } from '@/composables/useAppController';
import { appContextKey } from '@/composables/appContext';
import { DEMO_MODE } from '@/demo/flag';
import { pageMeta } from '@/config/pages';
import HomePage from '@/pages/HomePage.vue';
import InboxPage from '@/pages/InboxPage.vue';
import KnowledgePage from '@/pages/KnowledgePage.vue';
import CategoriesPage from '@/pages/CategoriesPage.vue';
import SettingsPage from '@/pages/SettingsPage.vue';
import LoginPage from '@/pages/LoginPage.vue';
import InstallPrompt from '@/components/InstallPrompt.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import NotificationDrawer from '@/components/NotificationDrawer.vue';

const context = useAppController();
provide(appContextKey, context);
const {
  viewportHeight,
  viewportOffsetTop,
  me,
  page,
  login,
  error,
  settings,
  busy,
  signingOut,
  handoffCount,
  menuOpen,
  online,
  toasts,
  dismissToast,
  categories,
  whatsappState,
  whatsappSidebarLabel,
  setPage,
  signOut,
} = context;
</script>

<template>
  <LoginPage v-if="!me" />
  <div
    v-else
    class="app-shell"
    :style="
      viewportHeight
        ? {
            '--app-viewport-height': `${viewportHeight}px`,
            '--app-viewport-offset-top': `${viewportOffsetTop}px`,
          }
        : undefined
    "
  >
    <div v-if="busy" class="app-progress" role="status" aria-label="Processando">
      <span aria-hidden="true"></span>
    </div>
    <TransitionGroup name="toast" tag="div" class="toast-stack" aria-label="Notificações">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-card"
        :class="'toast-' + toast.kind"
        :role="toast.kind === 'error' || toast.kind === 'warning' ? 'alert' : 'status'"
      >
        <span class="toast-icon" aria-hidden="true">
          <CheckCircle2 v-if="toast.kind === 'success'" :size="21" />
          <TriangleAlert
            v-else-if="toast.kind === 'error' || toast.kind === 'warning'"
            :size="21"
          />
          <Info v-else :size="21" />
        </span>
        <div class="toast-copy">
          <strong>
            {{
              toast.kind === 'error'
                ? 'Erro'
                : toast.kind === 'warning'
                  ? 'Atenção'
                  : toast.kind === 'success'
                    ? 'Sucesso'
                    : 'Aviso'
            }}
          </strong>
          <p>{{ toast.message }}</p>
        </div>
        <button
          type="button"
          class="toast-close"
          :aria-label="'Fechar notificação: ' + toast.message"
          @click="dismissToast(toast.id)"
        >
          <X :size="18" />
        </button>
      </div>
    </TransitionGroup>
    <NotificationDrawer />
    <div v-if="menuOpen" class="mobile-scrim" @click="menuOpen = false"></div>
    <aside
      class="desktop-side w-60 shrink-0 p-5 flex flex-col text-white"
      :class="{ open: menuOpen }"
    >
      <div class="flex items-center gap-3 px-2 mt-2 mb-10">
        <button
          class="brand-home-link flex items-center gap-3"
          type="button"
          aria-label="Ir para Início"
          @click="setPage('home')"
        >
          <img src="/logo-ui.png" alt="" class="sidebar-logo" />
          <b class="brand-word text-xl">
            Atend
            <span>IA</span>
          </b>
        </button>
        <button class="mobile-menu-close" aria-label="Fechar menu" @click="menuOpen = false">
          <X :size="22" />
        </button>
      </div>
      <nav class="space-y-1">
        <button class="side-link" :class="{ active: page === 'home' }" @click="setPage('home')">
          <House :size="19" />
          Início
        </button>
        <button class="side-link" :class="{ active: page === 'inbox' }" @click="setPage('inbox')">
          <MessageCircle :size="19" />
          Conversas
          <span
            v-if="handoffCount"
            class="ml-auto rounded-full bg-teal-500 px-2 text-xs text-white"
          >
            {{ handoffCount }}
          </span>
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'knowledge' }"
          @click="setPage('knowledge')"
        >
          <BookOpen :size="19" />
          Conhecimento
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'categories' }"
          @click="setPage('categories')"
        >
          <Tags :size="19" />
          Categorias
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'settings' }"
          @click="setPage('settings')"
        >
          <SettingsIcon :size="19" />
          Configurações
        </button>
      </nav>
      <div class="mt-auto border-t border-white/10 pt-5">
        <button
          class="sidebar-account-card"
          type="button"
          :aria-label="`Abrir configurações de ${me.name}. ${whatsappSidebarLabel}`"
          :aria-current="page === 'settings' ? 'page' : undefined"
          @click="setPage('settings')"
        >
          <span class="sidebar-account-avatar"><UserRound :size="18" /></span>
          <span class="sidebar-account-copy">
            <span class="sidebar-account-name">{{ me.name }}</span>
            <span class="sidebar-account-login">{{ me.login }}</span>
            <span v-if="DEMO_MODE" class="demo-badge">
              <Info :size="12" aria-hidden="true" />
              Demonstração
            </span>
            <span
              class="sidebar-whatsapp-status"
              :class="'is-' + whatsappState"
              role="status"
              aria-live="polite"
            >
              <span class="sidebar-whatsapp-dot" aria-hidden="true"></span>
              {{ whatsappSidebarLabel }}
            </span>
          </span>
        </button>
        <button
          class="side-link sidebar-logout"
          type="button"
          :disabled="signingOut"
          @click="signOut"
        >
          <LoaderCircle v-if="signingOut" :size="18" class="spin" />
          <LogOut v-else :size="18" />
          <span>{{ signingOut ? 'Saindo…' : 'Sair' }}</span>
        </button>
      </div>
    </aside>
    <main class="flex-1 min-w-0 flex flex-col">
      <div class="desktop-toolbar">
        <div class="desktop-toolbar-copy">
          <h1>{{ pageMeta[page].title }}</h1>
          <p>{{ pageMeta[page].subtitle }}</p>
        </div>
        <NotificationBell />
      </div>
      <header class="mobile-header">
        <button
          class="icon-button"
          aria-label="Abrir menu"
          :aria-expanded="menuOpen"
          @click="menuOpen = true"
        >
          <Menu :size="24" />
        </button>
        <button
          class="brand-home-link flex items-center gap-2"
          type="button"
          aria-label="Ir para Início"
          @click="setPage('home')"
        >
          <img src="/logo-ui.png" alt="" class="mobile-header-logo" />
          <b class="brand-word">
            Atend
            <span>IA</span>
          </b>
        </button>
        <NotificationBell />
      </header>
      <div v-if="!online" class="offline-banner" role="status">
        Sem conexão. O painel precisa alcançar o servidor para atualizar as conversas.
      </div>
      <div v-if="DEMO_MODE" class="demo-banner" role="note">Demonstração com dados fictícios</div>
      <HomePage v-if="page === 'home'" @navigate="setPage" />
      <InboxPage v-else-if="page === 'inbox'" />
      <KnowledgePage v-else-if="page === 'knowledge'" />
      <CategoriesPage v-else-if="page === 'categories'" />
      <SettingsPage v-else />
    </main>
  </div>
  <InstallPrompt />
</template>

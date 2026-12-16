<script setup lang="ts">
import {
  House,
  MessageCircle,
  Package,
  Truck,
  CreditCard,
  BookOpen,
  ChartNoAxesCombined,
  LogOut,
  UserRound,
  Menu,
  X,
  CheckCircle2,
  TriangleAlert,
  Info,
  LoaderCircle,
} from 'lucide-vue-next';
import { computed, defineAsyncComponent, provide, ref } from 'vue';
import { useAppController } from '@/composables/useAppController';
import { appContextKey } from '@/composables/appContext';
import { DEMO_MODE } from '@/demo/flag';
import { pageMeta } from '@/config/pages';
import { settingsSectionLabel } from '@/config/settingsSections';
import HomePage from '@/pages/HomePage.vue';
import InboxPage from '@/pages/InboxPage.vue';
import OrdersPage from '@/pages/OrdersPage.vue';
import DeliveriesPage from '@/pages/DeliveriesPage.vue';
import PaymentsPage from '@/pages/PaymentsPage.vue';
import KnowledgePage from '@/pages/KnowledgePage.vue';
import SettingsPage from '@/pages/SettingsPage.vue';
import AccountPage from '@/pages/AccountPage.vue';
import LoginPage from '@/pages/LoginPage.vue';
import InstallPrompt from '@/components/InstallPrompt.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import NotificationDrawer from '@/components/NotificationDrawer.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import SidebarAccountCard from '@/components/SidebarAccountCard.vue';
import SettingsNavGroup from '@/components/settings/SettingsNavGroup.vue';

const ResultsPage = defineAsyncComponent(() => import('@/pages/ResultsPage.vue'));

const context = useAppController();
provide(appContextKey, context);
const {
  viewportHeight,
  viewportOffsetTop,
  me,
  page,
  settingsSection,
  login,
  error,
  navOrdersEnabled,
  navDeliveryEnabled,
  navPaymentsEnabled,
  busy,
  signingOut,
  handoffCount,
  menuOpen,
  online,
  toasts,
  dismissToast,
  categories,
  setPage,
  signOut,
} = context;

const sidebarCollapsed = ref(false);
const desktopTitle = computed(() =>
  page.value === 'settings'
    ? settingsSectionLabel(settingsSection.value)
    : pageMeta[page.value].title,
);
const desktopSubtitle = computed(() =>
  page.value === 'settings' ? 'Configurações' : pageMeta[page.value].subtitle,
);
const mobileTitle = desktopTitle;
const mobileSubtitle = desktopSubtitle;
</script>

<template>
  <LoginPage v-if="!me" />
  <div
    v-else
    class="app-shell"
    :class="{ 'sidebar-collapsed': sidebarCollapsed }"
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
    <ConfirmDialog />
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
        <button
          class="side-link"
          :class="{ active: page === 'results' }"
          @click="setPage('results')"
        >
          <ChartNoAxesCombined :size="19" />
          Resultados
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
          v-if="navOrdersEnabled"
          class="side-link"
          :class="{ active: page === 'orders' }"
          @click="setPage('orders')"
        >
          <Package :size="19" />
          Pedidos
        </button>
        <button
          v-if="navDeliveryEnabled"
          class="side-link"
          :class="{ active: page === 'deliveries' }"
          @click="setPage('deliveries')"
        >
          <Truck :size="19" />
          Entregas
        </button>
        <button
          v-if="navPaymentsEnabled"
          class="side-link"
          :class="{ active: page === 'payments' }"
          @click="setPage('payments')"
        >
          <CreditCard :size="19" />
          Pagamentos
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'knowledge' }"
          @click="setPage('knowledge')"
        >
          <BookOpen :size="19" />
          Conhecimento
        </button>
        <SettingsNavGroup />
        <button
          class="side-link"
          :class="{ active: page === 'account' }"
          @click="setPage('account')"
        >
          <UserRound :size="19" />
          Minha conta
        </button>
      </nav>
      <div class="mt-auto border-t border-white/10 pt-5">
        <SidebarAccountCard />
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
          <button
            class="desktop-menu-toggle"
            type="button"
            aria-label="Alternar menu lateral"
            :aria-expanded="!sidebarCollapsed"
            @click="sidebarCollapsed = !sidebarCollapsed"
          >
            <Menu :size="20" />
          </button>
          <div class="desktop-toolbar-titles">
            <h1>{{ desktopTitle }}</h1>
            <p>{{ desktopSubtitle }}</p>
          </div>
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
        <div class="mobile-page-title">
          <h1>{{ mobileTitle }}</h1>
          <p>{{ mobileSubtitle }}</p>
        </div>
        <NotificationBell />
      </header>
      <div v-if="!online" class="offline-banner" role="status">
        Sem conexão. O painel precisa alcançar o servidor para atualizar as conversas.
      </div>
      <div v-if="DEMO_MODE" class="demo-banner" role="note">Demonstração com dados fictícios</div>
      <HomePage v-if="page === 'home'" />
      <ResultsPage v-else-if="page === 'results'" />
      <InboxPage v-else-if="page === 'inbox'" />
      <OrdersPage v-else-if="page === 'orders'" />
      <DeliveriesPage v-else-if="page === 'deliveries'" />
      <PaymentsPage v-else-if="page === 'payments' && navPaymentsEnabled" />
      <KnowledgePage v-else-if="page === 'knowledge'" />
      <SettingsPage v-else-if="page === 'settings'" />
      <AccountPage v-else />
    </main>
  </div>
  <InstallPrompt />
</template>

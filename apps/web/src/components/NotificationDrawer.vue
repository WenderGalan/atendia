<script setup lang="ts">
import {
  AlarmClock,
  Bell,
  BellOff,
  BookOpen,
  CalendarClock,
  CheckCheck,
  LoaderCircle,
  MessageCircle,
  Package,
  Truck,
  Send,
  Trash2,
  X,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { DEMO_MODE } from '@/demo/flag';
const {
  notificationsOpen,
  notifications,
  unreadNotifications,
  notificationsLoading,
  closeNotifications,
  markAllNotificationsRead,
  clearNotifications,
  openNotification,
  notificationsSupported,
  notificationSupportReason,
  pushPermission,
  pushServerEnabled,
  pushSubscribed,
  pushBusy,
  pushTesting,
  pushError,
  enableNotifications,
  disableNotifications,
  sendTestNotification,
} = useAppContext();

function timeLabel(value: string | Date | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
</script>

<template>
  <Transition name="notification-drawer">
    <div
      v-if="notificationsOpen"
      class="notification-drawer-backdrop"
      @click.self="closeNotifications"
    >
      <aside
        class="notification-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-drawer-title"
      >
        <header class="notification-drawer-header">
          <h2 id="notification-drawer-title">
            <Bell :size="19" aria-hidden="true" />
            Notificações
            <span v-if="unreadNotifications" class="notification-drawer-count">
              {{ unreadNotifications }}
            </span>
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar notificações"
            @click="closeNotifications"
          >
            <X :size="20" />
          </button>
        </header>
        <div class="notification-drawer-actions">
          <button
            class="text-action"
            type="button"
            :disabled="!unreadNotifications"
            @click="markAllNotificationsRead"
          >
            <CheckCheck :size="16" />
            Marcar lidas
          </button>
          <button
            class="text-action danger-link"
            type="button"
            :disabled="!notifications.length"
            @click="clearNotifications"
          >
            <Trash2 :size="16" />
            Limpar
          </button>
        </div>
        <div class="notification-list">
          <p v-if="notificationsLoading" class="notification-empty" role="status">
            <LoaderCircle :size="18" class="spin" aria-hidden="true" />
            Carregando…
          </p>
          <button
            v-for="item in notifications"
            :key="item.id"
            class="notification-item"
            :class="{ 'is-unread': !item.readAt }"
            type="button"
            @click="openNotification(item)"
          >
            <span class="notification-item-icon" :class="'kind-' + (item.kind || 'handoff')">
              <Package v-if="item.kind === 'order'" :size="18" />
              <CalendarClock v-else-if="item.kind === 'order-scheduled'" :size="18" />
              <Truck v-else-if="item.kind === 'delivery'" :size="18" />
              <BookOpen v-else-if="item.kind === 'knowledge'" :size="18" />
              <AlarmClock v-else-if="item.kind === 'waiting'" :size="18" />
              <MessageCircle v-else :size="18" />
            </span>
            <span class="notification-item-copy">
              <strong>{{ item.title }}</strong>
              <span>{{ item.body }}</span>
              <small>{{ timeLabel(item.createdAt) }}</small>
            </span>
            <span v-if="!item.readAt" class="notification-unread-dot" aria-label="Não lida" />
          </button>
          <p
            v-if="!notificationsLoading && !notifications.length"
            class="notification-empty"
            role="status"
          >
            Nenhuma notificação por aqui.
          </p>
        </div>
        <div class="notification-drawer-footer">
          <p v-if="DEMO_MODE" class="notification-push-hint">
            Notificações push não estão disponíveis nesta demonstração.
          </p>
          <template v-else>
            <template v-if="pushSubscribed">
              <button
                class="btn btn-danger"
                type="button"
                :disabled="pushBusy"
                :aria-busy="pushBusy"
                @click="disableNotifications"
              >
                <LoaderCircle v-if="pushBusy" :size="16" class="spin" />
                <BellOff v-else :size="16" />
                {{ pushBusy ? 'Desativando…' : 'Desativar notificações' }}
              </button>
              <button
                class="notification-test-link"
                type="button"
                :disabled="pushTesting"
                :aria-busy="pushTesting"
                @click="sendTestNotification"
              >
                <LoaderCircle v-if="pushTesting" :size="12" class="spin" />
                <Send v-else :size="12" />
                {{ pushTesting ? 'Enviando…' : 'Enviar teste' }}
              </button>
            </template>
            <template v-else>
              <p v-if="notificationSupportReason === 'insecure'" class="notification-push-hint">
                Notificações exigem HTTPS. Publique o AtendIA em um endereço seguro.
              </p>
              <p
                v-else-if="notificationSupportReason === 'ios-browser'"
                class="notification-push-hint"
              >
                No iPhone, abra pelo ícone na Tela de Início (iOS 16.4+) em vez do Safari.
              </p>
              <p v-else-if="!notificationsSupported" class="notification-push-hint">
                Este navegador não oferece notificações push.
              </p>
              <p v-else-if="!pushServerEnabled" class="notification-push-hint">
                O servidor ainda não tem as chaves de notificação configuradas.
              </p>
              <p v-else-if="pushPermission === 'denied'" class="notification-push-hint">
                As notificações estão bloqueadas. Libere a permissão no navegador ou sistema.
              </p>
              <button
                v-if="notificationsSupported && pushServerEnabled && pushPermission !== 'denied'"
                class="btn btn-soft"
                type="button"
                :disabled="pushBusy"
                :aria-busy="pushBusy"
                @click="enableNotifications"
              >
                <LoaderCircle v-if="pushBusy" :size="16" class="spin" />
                <Bell v-else :size="16" />
                {{ pushBusy ? 'Ativando…' : 'Ativar notificações' }}
              </button>
            </template>
            <p v-if="pushError" class="notification-push-error" role="alert">{{ pushError }}</p>
          </template>
        </div>
      </aside>
    </div>
  </Transition>
</template>

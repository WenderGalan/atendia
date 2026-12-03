<script setup lang="ts">
import { Bell } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const { unreadNotifications, notificationsOpen, toggleNotifications } = useAppContext();
</script>

<template>
  <button
    class="notification-bell"
    type="button"
    :aria-label="
      unreadNotifications
        ? `Notificações: ${unreadNotifications} não lida(s)`
        : 'Abrir central de notificações'
    "
    :aria-expanded="notificationsOpen"
    @click="toggleNotifications"
  >
    <Bell :size="22" aria-hidden="true" />
    <span v-if="unreadNotifications" class="notification-badge" aria-hidden="true">
      {{ unreadNotifications > 9 ? '9+' : unreadNotifications }}
    </span>
  </button>
</template>

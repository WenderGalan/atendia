<script setup lang="ts">
import { Info, UserRound } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { DEMO_MODE } from '@/demo/flag';

const { me, page, whatsappSidebarLabel, whatsappState, setPage } = useAppContext();
</script>

<template>
  <button
    class="sidebar-account-card"
    type="button"
    :aria-label="`Abrir minha conta de ${me.name}`"
    :aria-current="page === 'account' ? 'page' : undefined"
    @click="setPage('account')"
  >
    <span class="sidebar-account-avatar">
      <img v-if="me.avatar" :src="me.avatar" alt="" class="sidebar-account-image" />
      <UserRound v-else :size="18" />
    </span>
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
</template>

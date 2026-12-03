<script setup lang="ts">
import { Bell, BellOff, LoaderCircle, Send } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  notificationsSupported,
  pushPermission,
  pushServerEnabled,
  pushSubscribed,
  pushBusy,
  pushTesting,
  pushError,
  notificationSupportReason,
  enableNotifications,
  disableNotifications,
  sendTestNotification,
} = useAppContext();
</script>

<template>
  <div class="panel settings-card notifications-card">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Bell :size="20" />
      Notificações
    </h2>
    <p class="help-text">
      Receba um aviso no celular quando uma conversa pedir atendimento humano. Ao tocar na
      notificação, o painel abre direto na conversa do cliente.
    </p>
    <p
      v-if="notificationSupportReason === 'insecure'"
      class="notifications-status notifications-status--warn"
    >
      Notificações push exigem HTTPS. Este painel está sendo aberto por um endereço sem segurança.
      Publique o AtendIA em um domínio HTTPS e abra o PWA por esse endereço.
    </p>
    <p
      v-else-if="notificationSupportReason === 'ios-browser'"
      class="notifications-status notifications-status--warn"
    >
      No iPhone, abra o AtendIA pelo ícone na Tela de Início, não pelo Safari. As notificações
      também exigem iOS 16.4 ou superior.
    </p>
    <p v-else-if="!notificationsSupported" class="notifications-status notifications-status--warn">
      Este navegador não oferece notificações push. Atualize o iOS para 16.4 ou superior, instale o
      AtendIA na Tela de Início e abra pelo ícone.
    </p>
    <p
      v-else-if="pushPermission === 'denied'"
      class="notifications-status notifications-status--warn"
    >
      As notificações estão bloqueadas para este app. Libere a permissão nas configurações do
      navegador ou do sistema e tente novamente.
    </p>
    <p v-else-if="!pushServerEnabled" class="notifications-status notifications-status--warn">
      O servidor ainda não tem as chaves de notificação configuradas. Defina VAPID_PUBLIC_KEY e
      VAPID_PRIVATE_KEY no .env e reinicie a API.
    </p>
    <p v-else-if="pushSubscribed" class="notifications-status notifications-status--ok">
      Notificações ativas neste dispositivo.
    </p>
    <div class="notifications-actions">
      <button
        v-if="!pushSubscribed"
        class="btn"
        type="button"
        :disabled="
          pushBusy || !notificationsSupported || !pushServerEnabled || pushPermission === 'denied'
        "
        :aria-busy="pushBusy"
        @click="enableNotifications"
      >
        <LoaderCircle v-if="pushBusy" :size="17" class="spin" />
        <Bell v-else :size="17" />
        {{ pushBusy ? 'Ativando…' : 'Ativar notificações' }}
      </button>
      <template v-else>
        <button
          class="btn btn-soft"
          type="button"
          :disabled="pushBusy || pushTesting"
          :aria-busy="pushTesting"
          @click="sendTestNotification"
        >
          <LoaderCircle v-if="pushTesting" :size="17" class="spin" />
          <Send v-else :size="17" />
          {{ pushTesting ? 'Enviando…' : 'Enviar teste' }}
        </button>
        <button
          class="btn btn-light"
          type="button"
          :disabled="pushBusy"
          @click="disableNotifications"
        >
          <BellOff :size="17" />
          Desativar
        </button>
      </template>
    </div>
    <p v-if="pushError" class="message-generation-error" role="alert">{{ pushError }}</p>
    <p v-if="pushSubscribed" class="help-text">
      A permissão vale para este dispositivo. Repita a ativação em cada celular ou computador que
      for atender.
    </p>
  </div>
</template>

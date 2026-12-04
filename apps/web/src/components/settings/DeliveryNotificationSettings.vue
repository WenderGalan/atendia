<script setup lang="ts">
import { Bell } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import MessageEditor from '@/components/settings/MessageEditor.vue';
import type { MessageVariable } from '@/types/ui';

const { settings } = useAppContext();

const deliveryVariables: MessageVariable[] = [
  { token: 'entregador', label: 'Entregador' },
  { token: 'veiculo', label: 'Veículo' },
  { token: 'placa', label: 'Placa' },
  { token: 'acompanhamento', label: 'Acompanhamento' },
  { token: 'cliente', label: 'Cliente' },
];

const events = [
  {
    teamKey: 'deliveryNotifyRequested',
    customerKey: 'deliveryCustomerNotifyRequested',
    messageKey: 'deliveryRequestedMessage',
    label: 'Entrega solicitada',
    help: 'Confirma que a solicitação foi criada.',
  },
  {
    teamKey: 'deliveryNotifyPickup',
    customerKey: 'deliveryCustomerNotifyPickup',
    messageKey: 'deliveryPickupMessage',
    label: 'Entregador a caminho da loja',
    help: 'Mostra nome e veículo do entregador para a equipe.',
  },
  {
    teamKey: 'deliveryNotifyInTransit',
    customerKey: 'deliveryCustomerNotifyInTransit',
    messageKey: 'deliveryInTransitMessage',
    label: 'Pedido coletado / em rota',
    help: 'Avisa quando o pedido saiu da loja.',
  },
  {
    teamKey: 'deliveryNotifyDelivered',
    customerKey: 'deliveryCustomerNotifyDelivered',
    messageKey: 'deliveryDeliveredMessage',
    label: 'Entrega concluída',
    help: 'Avisa quando a Uber marca a entrega como entregue.',
  },
  {
    teamKey: 'deliveryNotifyCanceled',
    customerKey: 'deliveryCustomerNotifyCanceled',
    messageKey: 'deliveryCanceledMessage',
    label: 'Entrega cancelada',
    help: 'Avisa quando a entrega é cancelada.',
  },
];
</script>

<template>
  <div v-if="settings" class="delivery-notify-settings">
    <div class="delivery-address-heading">
      <Bell :size="18" aria-hidden="true" />
      <div>
        <b>Notificações de entrega</b>
        <p class="help-text">
          Escolha quem recebe cada evento. A Uber já avisa o cliente pelo telefone; use
          <b>Avisar cliente</b>
          somente se quiser uma mensagem própria pelo WhatsApp. A equipe recebe no app e no push.
        </p>
      </div>
    </div>
    <div class="delivery-notify-list">
      <div v-for="event in events" :key="event.teamKey" class="delivery-notify-row">
        <div class="delivery-notify-channels">
          <b>{{ event.label }}</b>
          <small>{{ event.help }}</small>
          <label class="delivery-channel-toggle">
            <input type="checkbox" v-model="settings[event.teamKey]" />
            <span>Notificar equipe (app)</span>
          </label>
          <label class="delivery-channel-toggle">
            <input type="checkbox" v-model="settings[event.customerKey]" />
            <span>Avisar cliente (WhatsApp)</span>
          </label>
        </div>
        <div class="delivery-notify-message">
          <MessageEditor
            :id="'delivery-message-' + event.teamKey"
            label="Mensagem ao cliente"
            :model-value="settings[event.messageKey]"
            :variables="deliveryVariables"
            :rows="2"
            :disabled="!settings[event.customerKey]"
            @update:model-value="settings[event.messageKey] = $event"
          />
        </div>
      </div>
    </div>
  </div>
</template>

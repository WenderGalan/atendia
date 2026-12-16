<script setup lang="ts">
import { useAppContext } from '@/composables/appContext';
import MessageEditor from '@/components/settings/MessageEditor.vue';
import type { MessageVariable } from '@/types/ui';

const { settings } = useAppContext();

const deliveryVariables: MessageVariable[] = [
  { token: 'entregador', label: 'Entregador', sample: 'Carlos Souza' },
  { token: 'veiculo', label: 'Veículo', sample: 'Honda CG 160' },
  { token: 'placa', label: 'Placa', sample: 'ABC1D23' },
  {
    token: 'acompanhamento',
    label: 'Acompanhamento',
    sample: 'https://www.uber.com/track/EXEMPLO',
  },
  { token: 'cliente', label: 'Cliente', sample: 'Maria Oliveira' },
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
    <p class="help-text">
      Escolha quem recebe cada evento. A Uber já avisa o cliente pelo telefone; use
      <b>Avisar cliente</b>
      somente se quiser uma mensagem própria pelo WhatsApp. A equipe recebe no app e no push.
    </p>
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

<script setup lang="ts">
import type { Component } from 'vue';
import {
  ArrowUpRight,
  BookOpen,
  ClipboardList,
  Clock3,
  CreditCard,
  Package,
  PackageSearch,
  PencilLine,
  Truck,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { orderKnowledgeSuggestions } from '@/constants/orderKnowledgeTopics';
import MessageEditor from '@/components/settings/MessageEditor.vue';
import type { MessageVariable } from '@/types/ui';

const { settings, createSuggestedTopic } = useAppContext();

const receivedVariables: MessageVariable[] = [
  {
    token: 'resumo',
    label: 'Resumo',
    sample:
      'Itens: 2x Ração Golden 15 kg\nEntrega: Rua das Flores, 123, Centro, Campo Grande/MS\nQuando: amanhã às 17h',
  },
];
const confirmedVariables: MessageVariable[] = [
  { token: 'total', label: 'Total', sample: 'R$ 135,00' },
  { token: 'valor_pedido', label: 'Valor do pedido', sample: 'R$ 120,00' },
  { token: 'entrega', label: 'Entrega', sample: 'R$ 15,00' },
  { token: 'link_pagamento', label: 'Link de pagamento', sample: 'Link do Mercado Pago' },
];
const canceledVariables: MessageVariable[] = [
  { token: 'motivo', label: 'Motivo', sample: 'Sem estoque' },
];
const paymentApprovedVariables: MessageVariable[] = [
  { token: 'numero_pedido', label: 'Número do pedido', sample: '1042' },
  { token: 'valor', label: 'Valor pago', sample: 'R$ 135,00' },
];

const knowledgeIcons: Record<string, Component> = {
  'how-to-order': ClipboardList,
  'pickup-hours': Clock3,
  availability: PackageSearch,
  delivery: Truck,
  payment: CreditCard,
  changes: PencilLine,
};

function iconFor(id: string) {
  return knowledgeIcons[id] || BookOpen;
}
</script>

<template>
  <div v-if="settings" class="panel settings-card">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Package :size="20" />
      Pedidos
    </h2>
    <p class="help-text orders-settings-intro">
      A IA coleta itens, entrega ou retirada, endereço e horário. O pedido só é registrado depois
      que o cliente confirma o resumo e fica aguardando revisão de um atendente.
    </p>

    <p v-if="settings.ordersEnabled && !settings.automationEnabled" class="help-text">
      Ative as respostas automáticas na aba Automação para a IA atender os pedidos.
    </p>

    <label class="settings-toggle">
      <input type="checkbox" v-model="settings.ordersEnabled" />
      <span>
        <b>Receber pedidos pela IA</b>
        <small>Quando desligado, a IA responde normalmente e não inicia pedidos.</small>
      </span>
    </label>

    <div class="orders-settings-options" :class="{ disabled: !settings.ordersEnabled }">
      <label class="settings-toggle">
        <input
          type="checkbox"
          v-model="settings.orderDeliveryEnabled"
          :disabled="!settings.ordersEnabled"
        />
        <span>
          <b>Aceitar entrega</b>
          <small>A IA pede o endereço completo antes de registrar.</small>
        </span>
      </label>
      <label class="settings-toggle">
        <input
          type="checkbox"
          v-model="settings.orderPickupEnabled"
          :disabled="!settings.ordersEnabled"
        />
        <span>
          <b>Aceitar retirada na loja</b>
          <small>A IA pergunta quando o cliente quer retirar.</small>
        </span>
      </label>
      <p
        v-if="
          settings.ordersEnabled && !settings.orderDeliveryEnabled && !settings.orderPickupEnabled
        "
        class="field-error"
        role="alert"
      >
        Habilite entrega ou retirada para receber pedidos.
      </p>
    </div>

    <div class="orders-settings-messages">
      <MessageEditor
        id="order-received-message"
        label="Mensagem ao registrar o pedido"
        v-model="settings.orderReceivedMessage"
        :variables="receivedVariables"
        :rows="3"
        hint="Enviada pela IA quando o pedido é registrado e encaminhado ao atendente."
      />
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.orderReceivedNotifyEnabled" />
        <span>
          <b>Enviar esta mensagem automaticamente</b>
          <small>Quando a IA registra o pedido, o aviso de recebimento é enviado ao cliente.</small>
        </span>
      </label>
      <MessageEditor
        id="order-confirmed-message"
        label="Mensagem ao confirmar"
        v-model="settings.orderConfirmedMessage"
        :variables="confirmedVariables"
        :rows="3"
        hint="Enviada quando o atendente confirma e escolhe avisar o cliente. Sem variável de total, o total é acrescentado ao final. Com a entrega isenta, a variável Entrega mostra “gratuito” em vez do valor."
      />
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.orderConfirmedNotifyEnabled" />
        <span>
          <b>Marcar o aviso ao cliente por padrão</b>
          <small>A equipe ainda pode marcar ou desmarcar o aviso ao confirmar cada pedido.</small>
        </span>
      </label>
      <MessageEditor
        id="order-canceled-message"
        label="Mensagem ao cancelar"
        v-model="settings.orderCanceledMessage"
        :variables="canceledVariables"
        :rows="3"
        hint="Sem o motivo, a linha com a variável é removida. Se a mensagem ficar em branco, a opção de notificar fica indisponível."
      />
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.orderCanceledNotifyEnabled" />
        <span>
          <b>Marcar o aviso ao cliente por padrão</b>
          <small>A equipe ainda pode marcar ou desmarcar o aviso ao cancelar cada pedido.</small>
        </span>
      </label>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.paymentCustomerNotifyEnabled" />
        <span>
          <b>Enviar confirmação automática de pagamento</b>
          <small>
            Enviada uma vez pelo WhatsApp quando o Mercado Pago confirmar o pagamento. Uma falha não
            desfaz a confirmação e pode ser reenviada em Pagamentos.
          </small>
        </span>
      </label>
      <MessageEditor
        id="payment-approved-message"
        label="Mensagem ao confirmar pagamento"
        v-model="settings.paymentApprovedMessage"
        :variables="paymentApprovedVariables"
        :rows="3"
        hint="Usa os dados da cobrança confirmada. Se ficar em branco, o envio automático fica desabilitado."
      />
    </div>

    <div class="orders-settings-knowledge">
      <div class="orders-knowledge-heading">
        <BookOpen :size="18" />
        <div>
          <b>Base de conhecimento para pedidos</b>
          <p class="help-text">
            Cadastre os tópicos de Pedidos e Entrega no Conhecimento com as informações reais da
            loja. Escolha um modelo para abrir o formulário já preenchido:
          </p>
        </div>
      </div>
      <div class="orders-knowledge-grid">
        <button
          v-for="suggestion in orderKnowledgeSuggestions"
          :key="suggestion.id"
          class="orders-knowledge-card"
          type="button"
          @click="createSuggestedTopic(suggestion)"
        >
          <component :is="iconFor(suggestion.id)" :size="18" aria-hidden="true" />
          <span>
            <b>{{ suggestion.title }}</b>
            <small>{{ suggestion.description }}</small>
          </span>
          <ArrowUpRight :size="15" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

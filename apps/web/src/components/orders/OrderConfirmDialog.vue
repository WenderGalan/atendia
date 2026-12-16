<script setup lang="ts">
import { computed, ref } from 'vue';
import { Bell, CheckCircle2, LoaderCircle, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { renderOrderConfirmedMessage } from '@/utils/orderMessage';
import type { Order } from '@/types/orders';

const props = defineProps<{ order: Order; loading: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (
    event: 'confirm',
    payload: {
      notify: boolean;
      orderValueCents: number;
      paymentConfirmed: boolean;
      waiveDeliveryFee: boolean;
    },
  ): void;
}>();

const { settings, formatWhatsappPhone, orderNoticeDefault } = useAppContext();

const message = computed(() => String(settings.value?.orderConfirmedMessage || '').trim());
const simulation = computed(() => props.order.origin === 'simulation');
const orderNumber = computed(() =>
  props.order.number ? String(props.order.number) : props.order._id.slice(-6),
);
const orderValue = ref((props.order.orderValueCents || 0) / 100);
const paymentConfirmed = ref(!!props.order.paymentConfirmedAt);
const waiveDeliveryFee = ref(!!props.order.deliveryFeeWaived);
const notify = ref(!!message.value && orderNoticeDefault.value);
const canNotify = computed(() => !!message.value);
const deliveryFee = computed(() =>
  props.order.fulfillment === 'DELIVERY'
    ? props.order.deliveryFeeCents || props.order.quote?.feeCents || 0
    : 0,
);
const safeOrderValue = computed(() =>
  Number.isFinite(Number(orderValue.value)) ? Number(orderValue.value) : 0,
);
const chargedDeliveryFee = computed(() => (waiveDeliveryFee.value ? 0 : deliveryFee.value));
const totalCents = computed(
  () => Math.round(safeOrderValue.value * 100) + chargedDeliveryFee.value,
);
const previewMessage = computed(() =>
  renderOrderConfirmedMessage(
    message.value,
    Math.max(0, Math.round(safeOrderValue.value * 100)),
    deliveryFee.value,
    { deliveryFeeWaived: waiveDeliveryFee.value },
  ),
);
const paymentBlocked = computed(() => paymentConfirmed.value && totalCents.value <= 0);
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const phone = computed(() =>
  props.order.chatId === '__simulation__'
    ? 'Simulação local'
    : props.order.contactName?.trim() || formatWhatsappPhone(props.order.chatId),
);

function submit() {
  if (paymentBlocked.value) return;
  emit('confirm', {
    notify: canNotify.value && notify.value,
    orderValueCents: Math.max(0, Math.round(safeOrderValue.value * 100)),
    paymentConfirmed: paymentConfirmed.value,
    waiveDeliveryFee: waiveDeliveryFee.value && props.order.fulfillment === 'DELIVERY',
  });
}

function close() {
  if (!props.loading) emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div class="draft-modal-backdrop" @click.self="close" @keydown.esc.stop="close">
      <div
        class="panel conversation-state-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-confirm-title"
      >
        <div class="conversation-state-header">
          <h2 id="order-confirm-title">
            <span class="confirm-dialog-icon" aria-hidden="true">
              <CheckCircle2 :size="18" />
            </span>
            Confirmar pedido #{{ orderNumber }}
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar confirmação"
            :disabled="loading"
            @click="close"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="conversation-state-text">
          <template v-if="simulation">O pedido de teste será marcado como confirmado.</template>
          <template v-else>
            O pedido de
            <strong>{{ phone }}</strong>
            será marcado como confirmado.
          </template>
        </p>
        <div class="order-confirm-summary">
          <span>Resumo registrado</span>
          <p class="whitespace-pre-line">{{ order.summary }}</p>
        </div>
        <div class="order-payment-fields">
          <div>
            <label class="label" for="order-value">Valor do pedido (R$)</label>
            <input
              id="order-value"
              class="field"
              type="number"
              min="0"
              step="0.01"
              v-model.number="orderValue"
              :disabled="loading"
            />
          </div>
          <div class="order-payment-line">
            <span>Entrega</span>
            <strong>
              {{
                order.fulfillment === 'DELIVERY'
                  ? waiveDeliveryFee
                    ? 'Gratuita (isenta)'
                    : money(deliveryFee)
                  : '—'
              }}
            </strong>
          </div>
          <div class="order-payment-total">
            <span>Total</span>
            <strong>{{ money(totalCents) }}</strong>
          </div>
          <label v-if="order.fulfillment === 'DELIVERY'" class="order-payment-waive">
            <input type="checkbox" v-model="waiveDeliveryFee" :disabled="loading" />
            <span>
              <b>Isentar entrega</b>
              <small>
                O cliente não paga a entrega. O total considera apenas o valor do pedido.
              </small>
            </span>
          </label>
        </div>
        <label v-if="!simulation" class="order-payment-check">
          <input type="checkbox" v-model="paymentConfirmed" :disabled="loading" />
          <span>
            <b>Pagamento confirmado</b>
            <small>Libera a solicitação da entrega para este pedido.</small>
          </span>
        </label>
        <p v-if="paymentBlocked" class="field-error" role="alert">
          Informe o valor do pedido antes de marcar o pagamento.
        </p>

        <p v-if="simulation" class="help-text mt-4">
          Pedido de teste da simulação: o aviso escolhido aparece somente na conversa de simulação e
          nunca é enviado ao WhatsApp.
        </p>
        <label v-if="canNotify" class="notice-toggle">
          <input
            type="checkbox"
            role="switch"
            :aria-checked="notify"
            v-model="notify"
            :disabled="loading"
          />
          <span>
            <b>{{ simulation ? 'Avisar o cliente' : 'Avisar o cliente pelo WhatsApp' }}</b>
            <small v-if="notify">
              {{
                simulation
                  ? 'O aviso configurado será exibido na simulação.'
                  : 'O cliente recebe a mensagem de confirmação configurada.'
              }}
            </small>
            <small v-else>
              {{
                simulation
                  ? 'Nenhum aviso será exibido na simulação.'
                  : 'O cliente não será avisado.'
              }}
            </small>
          </span>
        </label>
        <div v-if="notify && message" class="conversation-state-preview notice-preview">
          <span>
            {{ simulation ? 'Mensagem que aparecerá na simulação' : 'Mensagem que será enviada' }}
          </span>
          <p>{{ previewMessage }}</p>
        </div>
        <p v-else-if="!canNotify" class="help-text">
          {{
            simulation
              ? 'Nenhuma mensagem de confirmação configurada. O aviso não será exibido na simulação.'
              : 'Nenhuma mensagem de confirmação configurada. O cliente não será avisado.'
          }}
        </p>

        <div class="conversation-state-actions">
          <button class="btn btn-light" type="button" :disabled="loading" @click="close">
            <X :size="17" />
            Voltar
          </button>
          <button
            class="btn"
            type="button"
            :disabled="loading || paymentBlocked"
            :aria-busy="loading"
            @click="submit"
          >
            <LoaderCircle v-if="loading" :size="17" class="spin" aria-hidden="true" />
            <Bell v-else :size="17" aria-hidden="true" />
            {{ loading ? 'Confirmando…' : 'Confirmar pedido' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

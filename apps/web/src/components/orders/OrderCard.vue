<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  Ban,
  CheckCircle2,
  Clock3,
  Copy,
  CreditCard,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Package,
  PackageCheck,
  Pencil,
  RefreshCw,
  Store,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import CopyButton from '@/components/common/CopyButton.vue';
import MoreActionsSheet from '@/components/common/MoreActionsSheet.vue';
import OrderCardDetails from '@/components/orders/OrderCardDetails.vue';
import { copyText } from '@/utils/clipboard';
import { formatOrderScheduledFor } from '@/utils/orderSchedule';
import type { Order } from '@/types/orders';
import type { ActionSheetItem } from '@/types/ui';

const props = defineProps<{ order: Order; saving: boolean }>();
const emit = defineEmits<{
  (event: 'open-chat'): void;
  (event: 'edit'): void;
  (event: 'confirm'): void;
  (event: 'complete'): void;
  (event: 'cancel'): void;
  (event: 'quote'): void;
  (event: 'payment'): void;
  (event: 'payments'): void;
  (event: 'request-delivery'): void;
  (event: 'refresh-delivery'): void;
  (event: 'cancel-delivery'): void;
  (event: 'delete'): void;
}>();

const { settings, formatWhatsappPhone, showToast } = useAppContext();

const sheetOpen = ref(false);
const simulation = computed(() => props.order.chatId === '__simulation__');
const orderNumber = computed(() =>
  props.order.number ? String(props.order.number) : props.order._id.slice(-6),
);
const customerLabel = computed(() =>
  simulation.value
    ? 'Simulação local'
    : props.order.contactName?.trim() || formatWhatsappPhone(props.order.chatId),
);
const phoneLabel = computed(() =>
  simulation.value ? '' : formatWhatsappPhone(props.order.chatId),
);
const showPhone = computed(
  () => !!phoneLabel.value && !!props.order.contactName?.trim() && !simulation.value,
);

const statusLabel = computed(
  () =>
    ({
      AWAITING_REVIEW: 'Aguardando revisão',
      CONFIRMED: 'Confirmado',
      COMPLETED: 'Finalizado',
      CANCELED: 'Cancelado',
    })[props.order.status],
);
const statusPill = computed(
  () =>
    ({
      AWAITING_REVIEW: 'status-pending',
      CONFIRMED: 'status-confirmed',
      COMPLETED: 'status-completed',
      CANCELED: 'status-canceled',
    })[props.order.status],
);
const toneClass = computed(
  () =>
    ({
      AWAITING_REVIEW: 'tone-pending',
      CONFIRMED: 'tone-confirmed',
      COMPLETED: 'tone-completed',
      CANCELED: 'tone-canceled',
    })[props.order.status],
);

function formatDate(value?: string | null, withTime = true) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: withTime ? undefined : 'numeric',
    hour: withTime ? '2-digit' : undefined,
    minute: withTime ? '2-digit' : undefined,
  });
}

const createdLabel = computed(() => formatDate(props.order.createdAt));
const scheduleFact = computed(() =>
  [
    String(props.order.scheduleText || '').trim(),
    formatOrderScheduledFor(
      props.order.scheduledFor,
      settings.value?.attendantTimeZone || undefined,
    ),
  ]
    .filter(Boolean)
    .join(' · '),
);
const fulfillmentLabel = computed(() =>
  props.order.fulfillment === 'DELIVERY' ? 'Entrega' : 'Retirada na loja',
);

const quote = computed(() => props.order.quote || null);
const now = ref(Date.now());
const clock = setInterval(() => (now.value = Date.now()), 30_000);
onBeforeUnmount(() => clearInterval(clock));
const quoteExpired = computed(
  () => !!quote.value?.expiresAt && new Date(quote.value.expiresAt).getTime() < now.value,
);
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

const deliveryActive = computed(
  () =>
    !!props.order.delivery &&
    ['requested', 'pending', 'pickup', 'in_transit'].includes(props.order.delivery.status),
);

const deliveryQuoteEnabled = computed(() => !!settings.value?.deliveryQuoteEnabled);
const gatewayPayment = computed(() => !!props.order.payment);
const paymentSatisfied = computed(() =>
  props.order.payment
    ? ['paid', 'paid_manual'].includes(props.order.payment.state)
    : !!props.order.paymentConfirmedAt,
);
const canUseQuote = computed(
  () =>
    deliveryQuoteEnabled.value &&
    (props.order.status === 'AWAITING_REVIEW' ||
      (props.order.status === 'CONFIRMED' && !props.order.delivery)),
);
const deliveryAvailable = computed(
  () =>
    deliveryQuoteEnabled.value &&
    props.order.status === 'CONFIRMED' &&
    props.order.fulfillment === 'DELIVERY' &&
    paymentSatisfied.value &&
    !!quote.value &&
    !quoteExpired.value &&
    (!props.order.delivery || props.order.delivery.status === 'canceled'),
);
const paymentPending = computed(
  () => props.order.status === 'CONFIRMED' && !paymentSatisfied.value,
);

type PrimaryKey = 'confirm' | 'payment' | 'quote' | 'delivery' | 'complete' | 'chat';

const primaryKey = computed<PrimaryKey>(() => {
  if (props.order.status === 'AWAITING_REVIEW') return 'confirm';
  if (props.order.status === 'CONFIRMED') {
    if (paymentPending.value) return 'payment';
    if (props.order.fulfillment === 'DELIVERY' && deliveryQuoteEnabled.value) {
      if (deliveryActive.value || props.order.delivery?.status === 'delivered') return 'complete';
      if (!quote.value || quoteExpired.value) return 'quote';
      if (!props.order.delivery || props.order.delivery.status === 'canceled') return 'delivery';
    }
    return 'complete';
  }
  return 'chat';
});

const primaryMeta = computed(() => {
  const map = {
    confirm: { label: 'Confirmar', icon: CheckCircle2 },
    payment: {
      label: gatewayPayment.value ? 'Acompanhar pagamento' : 'Confirmar pagamento',
      icon: CreditCard,
    },
    quote: { label: quote.value ? 'Recalcular entrega' : 'Calcular entrega', icon: RefreshCw },
    delivery: { label: 'Solicitar entrega', icon: Truck },
    complete: { label: 'Finalizar', icon: PackageCheck },
    chat: { label: 'Abrir conversa', icon: MessageCircle },
  } as const;
  return map[primaryKey.value];
});
const primaryBusy = computed(
  () => props.saving && ['payment', 'quote', 'complete'].includes(primaryKey.value),
);

function runPrimary() {
  switch (primaryKey.value) {
    case 'confirm':
      return emit('confirm');
    case 'payment':
      return gatewayPayment.value ? emit('payments') : emit('payment');
    case 'quote':
      return emit('quote');
    case 'delivery':
      return emit('request-delivery');
    case 'complete':
      return emit('complete');
    default:
      return emit('open-chat');
  }
}

const menuItems = computed<ActionSheetItem[]>(() => {
  const items: ActionSheetItem[] = [];
  if (primaryKey.value !== 'chat')
    items.push({ key: 'chat', label: 'Abrir conversa', icon: MessageCircle });

  if (props.order.status === 'AWAITING_REVIEW') {
    items.push({ key: 'edit', label: 'Editar pedido', icon: Pencil });
  }

  if (props.order.status === 'CONFIRMED') {
    if (primaryKey.value !== 'complete' && !paymentPending.value)
      items.push({ key: 'complete', label: 'Finalizar pedido', icon: PackageCheck });
    if (paymentPending.value && primaryKey.value !== 'payment')
      items.push({
        key: 'payment',
        label: gatewayPayment.value ? 'Acompanhar pagamento' : 'Confirmar pagamento',
        icon: CreditCard,
      });
    if (canUseQuote.value && primaryKey.value !== 'quote')
      items.push({
        key: 'quote',
        label: quote.value ? 'Recalcular entrega' : 'Calcular entrega',
        icon: RefreshCw,
      });
    if (deliveryAvailable.value && primaryKey.value !== 'delivery')
      items.push({ key: 'delivery', label: 'Solicitar entrega', icon: Truck });
    if (deliveryActive.value)
      items.push({ key: 'refresh-delivery', label: 'Atualizar entrega', icon: RefreshCw });
  }

  items.push({ key: 'copy-id', label: 'Copiar ID do pedido', icon: Copy });

  if (props.order.status === 'AWAITING_REVIEW')
    items.push({ key: 'cancel', label: 'Cancelar pedido', icon: XCircle, danger: true });
  if (props.order.status === 'CONFIRMED' && deliveryActive.value)
    items.push({ key: 'cancel-delivery', label: 'Cancelar entrega', icon: Ban, danger: true });
  if (props.order.status !== 'AWAITING_REVIEW')
    items.push({ key: 'delete', label: 'Excluir pedido', icon: Trash2, danger: true });

  return items;
});

async function onMenuSelect(key: string) {
  sheetOpen.value = false;
  if (key === 'copy-id') {
    const ok = await copyText(props.order._id);
    showToast(
      ok ? 'success' : 'error',
      ok ? 'ID do pedido copiado.' : 'Não foi possível copiar. Tente novamente.',
    );
    return;
  }
  switch (key) {
    case 'chat':
      return emit('open-chat');
    case 'edit':
      return emit('edit');
    case 'cancel':
      return emit('cancel');
    case 'complete':
      return emit('complete');
    case 'payment':
      return gatewayPayment.value ? emit('payments') : emit('payment');
    case 'quote':
      return emit('quote');
    case 'delivery':
      return emit('request-delivery');
    case 'refresh-delivery':
      return emit('refresh-delivery');
    case 'cancel-delivery':
      return emit('cancel-delivery');
    case 'delete':
      return emit('delete');
  }
}
</script>
<template>
  <article class="panel order-card" :class="toneClass">
    <header class="order-card-head">
      <div class="order-head-main">
        <div class="order-head-row">
          <span class="status-pill" :class="statusPill">{{ statusLabel }}</span>
          <span
            v-if="order.status === 'COMPLETED' && order.delivery?.status === 'delivered'"
            class="status-pill status-confirmed"
          >
            Entregue
          </span>
          <span v-if="order.origin === 'simulation'" class="test-pill">Teste</span>
          <span class="order-id">
            <span class="order-id-label">#{{ orderNumber }}</span>
            <CopyButton
              compact
              :value="orderNumber"
              label="Copiar número do pedido"
              toast="Número do pedido copiado."
              :size="14"
            />
          </span>
        </div>
        <p class="order-customer">
          <span>{{ customerLabel }}</span>
          <small v-if="showPhone" class="order-phone">{{ phoneLabel }}</small>
        </p>
      </div>
      <div class="order-head-side">
        <small class="order-created">Recebido em {{ createdLabel }}</small>
        <span v-if="saving" class="order-saving" role="status">
          <LoaderCircle :size="13" class="spin" aria-hidden="true" />
          Atualizando…
        </span>
      </div>
    </header>

    <div class="order-facts">
      <span class="order-fact">
        <Truck v-if="order.fulfillment === 'DELIVERY'" :size="13" aria-hidden="true" />
        <Store v-else :size="13" aria-hidden="true" />
        {{ fulfillmentLabel }}
      </span>
      <span class="order-fact">
        <Clock3 :size="13" aria-hidden="true" />
        {{ scheduleFact }}
      </span>
      <span class="order-fact">
        <Package :size="13" aria-hidden="true" />
        {{ order.items.length }} {{ order.items.length === 1 ? 'item' : 'itens' }}
      </span>
      <span v-if="paymentSatisfied" class="order-fact is-paid">
        <CheckCircle2 :size="13" aria-hidden="true" />
        {{ order.payment?.state === 'paid_manual' ? 'Pago manualmente' : 'Pagamento confirmado' }}
      </span>
      <span v-else-if="order.status === 'CONFIRMED' && order.payment" class="order-fact is-due">
        <Clock3 :size="13" aria-hidden="true" />
        {{ order.payment.label }}
      </span>
      <span v-else-if="order.status === 'CONFIRMED'" class="order-fact is-due">
        <Clock3 :size="13" aria-hidden="true" />
        Pagamento pendente
      </span>
      <span v-if="quote && !order.delivery" class="order-fact">
        <Truck :size="13" aria-hidden="true" />
        {{ order.deliveryFeeWaived ? 'Entrega isenta' : `Entrega ${money(quote.feeCents)}` }}
        <template v-if="quoteExpired">(expirada)</template>
      </span>
      <span v-if="order.totalCents" class="order-fact">
        <b>{{ money(order.totalCents) }}</b>
      </span>
    </div>

    <OrderCardDetails
      :order="order"
      :saving="saving"
      :quote-expired="quoteExpired"
      @quote="emit('quote')"
    />

    <footer class="order-card-foot">
      <button
        class="btn card-primary"
        :class="{ 'btn-soft': primaryKey === 'chat' }"
        type="button"
        :disabled="saving"
        :aria-busy="primaryBusy"
        @click="runPrimary"
      >
        <LoaderCircle v-if="primaryBusy" :size="17" class="spin" aria-hidden="true" />
        <component :is="primaryMeta.icon" v-else :size="17" aria-hidden="true" />
        {{ primaryMeta.label }}
      </button>
      <button
        class="card-more"
        type="button"
        :disabled="saving"
        :aria-label="`Mais ações do pedido #${orderNumber}`"
        aria-haspopup="dialog"
        @click="sheetOpen = true"
      >
        <MoreHorizontal :size="20" aria-hidden="true" />
      </button>
    </footer>

    <MoreActionsSheet
      :open="sheetOpen"
      :title="`Ações do pedido #${orderNumber}`"
      :items="menuItems"
      @close="sheetOpen = false"
      @select="onMenuSelect"
    />
  </article>
</template>

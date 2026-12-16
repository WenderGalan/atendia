<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronDown, ExternalLink, LoaderCircle, MapPin, RefreshCw, Truck } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import CopyButton from '@/components/common/CopyButton.vue';
import DeliveryProgress from '@/components/delivery/DeliveryProgress.vue';
import { formatOrderItemQuantity } from '@/utils/orderItems';
import { formatOrderScheduledFor } from '@/utils/orderSchedule';
import type { Order } from '@/types/orders';

const props = defineProps<{ order: Order; saving: boolean; quoteExpired: boolean }>();
const emit = defineEmits<{ (event: 'quote'): void }>();

const { settings, formatWhatsappPhone } = useAppContext();
const expanded = ref(false);

function formatDate(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const createdLabel = computed(() => formatDate(props.order.createdAt));
const confirmedLabel = computed(() => formatDate(props.order.confirmedAt));
const completedLabel = computed(() => formatDate(props.order.completedAt));
const canceledLabel = computed(() => formatDate(props.order.canceledAt));
const scheduledLabel = computed(() =>
  formatOrderScheduledFor(props.order.scheduledFor, settings.value?.attendantTimeZone || undefined),
);

const addressLabel = computed(() => {
  const address = props.order.address;
  const line = [address.street, address.number].filter(Boolean).join(', ');
  const city = [address.city, address.state].filter(Boolean).join('/');
  return [
    line,
    address.complement,
    address.neighborhood,
    city,
    address.postalCode ? `CEP ${address.postalCode}` : '',
    address.reference ? `Referência: ${address.reference}` : '',
  ]
    .filter(Boolean)
    .join(', ');
});

const quote = computed(() => props.order.quote || null);
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const quoteFee = computed(() =>
  quote.value
    ? new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: quote.value.currency || 'BRL',
      }).format(quote.value.feeCents / 100)
    : '',
);
const quoteEta = computed(() =>
  quote.value?.etaMinutes ? `Chega em ~${quote.value.etaMinutes} min` : '',
);
const quoteExpiry = computed(() => {
  if (!quote.value?.expiresAt) return '';
  const date = new Date(quote.value.expiresAt);
  if (Number.isNaN(date.getTime())) return '';
  return `válida até ${date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
});

const deliveryStatusLabel = computed(() => {
  const labels: Record<string, string> = {
    requested: 'Solicitada',
    pending: 'Aguardando entregador',
    pickup: 'Coletando',
    in_transit: 'Em rota',
    delivered: 'Entregue',
    canceled: 'Cancelada',
  };
  return labels[props.order.delivery?.status || ''] || '';
});
const deliveryPill = computed(() => {
  const pills: Record<string, string> = {
    requested: 'status-waiting',
    pending: 'status-waiting',
    pickup: 'status-transit',
    in_transit: 'status-transit',
    delivered: 'status-confirmed',
    canceled: 'status-canceled',
  };
  return pills[props.order.delivery?.status || ''] || '';
});
const courierLabel = computed(() => {
  const delivery = props.order.delivery;
  if (!delivery?.courierName) return '';
  return [delivery.courierVehicle, delivery.courierPlate].filter(Boolean).join(' · ');
});

const deliveryQuoteEnabled = computed(() => !!settings.value?.deliveryQuoteEnabled);
const showQuoteBlock = computed(
  () =>
    props.order.fulfillment === 'DELIVERY' &&
    deliveryQuoteEnabled.value &&
    (props.order.status === 'AWAITING_REVIEW' ||
      (props.order.status === 'CONFIRMED' && !props.order.delivery)),
);
const showPhone = computed(() => props.order.chatId !== '__simulation__' && !!props.order.chatId);
const formattedPhone = computed(() => formatWhatsappPhone(props.order.chatId));
const hasTotals = computed(
  () =>
    !!props.order.totalCents ||
    !!props.order.orderValueCents ||
    (props.order.fulfillment === 'DELIVERY' &&
      (!!props.order.deliveryFeeCents || !!props.order.deliveryFeeWaived)),
);
</script>

<template>
  <div class="order-card-body">
    <div v-show="!expanded" class="order-preview">
      <p class="order-preview-item">
        <template v-if="order.items[0]">
          <strong v-if="order.items[0].quantity">
            {{ formatOrderItemQuantity(order.items[0].quantity) }}
          </strong>
          {{ order.items[0].description }}
        </template>
        <span v-if="order.items.length > 1" class="order-preview-more">
          +{{ order.items.length - 1 }} {{ order.items.length - 1 === 1 ? 'item' : 'itens' }}
        </span>
      </p>
      <div v-if="order.fulfillment === 'DELIVERY' && addressLabel" class="order-address-row">
        <p class="order-address-line">
          <MapPin :size="15" aria-hidden="true" />
          <span class="order-preview-address-text">{{ addressLabel }}</span>
          <CopyButton
            compact
            :value="addressLabel"
            label="Copiar endereço"
            toast="Endereço copiado."
            :size="14"
          />
        </p>
      </div>
      <div v-if="order.delivery && order.status !== 'COMPLETED'" class="order-preview-live">
        <span class="status-pill" :class="deliveryPill">{{ deliveryStatusLabel }}</span>
        <a
          v-if="order.delivery.trackingUrl"
          class="text-action"
          :href="order.delivery.trackingUrl"
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink :size="14" aria-hidden="true" />
          Acompanhar
        </a>
        <small v-if="courierLabel">{{ courierLabel }}</small>
      </div>
      <button
        v-if="
          order.status === 'AWAITING_REVIEW' &&
          order.fulfillment === 'DELIVERY' &&
          deliveryQuoteEnabled &&
          (!quote || quoteExpired)
        "
        class="btn btn-soft btn-sm order-preview-action"
        type="button"
        :disabled="saving"
        :aria-busy="saving"
        @click="emit('quote')"
      >
        <LoaderCircle v-if="saving" :size="14" class="spin" aria-hidden="true" />
        <RefreshCw v-else :size="14" aria-hidden="true" />
        {{ quote ? 'Recalcular entrega' : 'Calcular entrega' }}
      </button>
    </div>

    <div :id="`order-detail-${order._id}`" class="order-detail-grid" :class="{ open: expanded }">
      <section class="order-block">
        <h3>Itens</h3>
        <ul class="order-items-list">
          <li v-for="(item, index) in order.items" :key="index">
            <strong v-if="item.quantity">{{ formatOrderItemQuantity(item.quantity) }}</strong>
            {{ item.description }}
            <span v-if="item.notes" class="order-item-notes">— {{ item.notes }}</span>
          </li>
        </ul>
      </section>

      <section v-if="order.fulfillment === 'DELIVERY' && addressLabel" class="order-block">
        <h3>Endereço</h3>
        <div class="order-address-row">
          <p class="order-address-line">
            <MapPin :size="15" aria-hidden="true" />
            <span>{{ addressLabel }}</span>
            <CopyButton
              compact
              :value="addressLabel"
              label="Copiar endereço"
              toast="Endereço copiado."
              :size="14"
            />
          </p>
        </div>
      </section>

      <section v-if="showQuoteBlock" class="order-block">
        <h3>Cotação de entrega</h3>
        <div class="order-quote-box">
          <div v-if="quote" class="order-quote-info" :class="{ expired: quoteExpired }">
            <span>Valor</span>
            <strong>{{ quoteFee }}</strong>
            <small v-if="quoteEta">{{ quoteEta }}</small>
            <small>{{ quoteExpired ? 'Cotação expirada' : quoteExpiry }}</small>
          </div>
          <div v-else class="order-quote-info">
            <span>Sem cotação de entrega.</span>
          </div>
          <button
            v-if="order.status === 'AWAITING_REVIEW'"
            class="btn btn-soft btn-sm order-quote-action"
            type="button"
            :disabled="saving"
            :aria-busy="saving"
            @click="emit('quote')"
          >
            <LoaderCircle v-if="saving" :size="14" class="spin" aria-hidden="true" />
            <RefreshCw v-else :size="14" aria-hidden="true" />
            {{ quote ? 'Recalcular' : 'Calcular' }}
          </button>
        </div>
      </section>

      <section v-if="order.delivery" class="order-block">
        <h3>Entrega</h3>
        <div class="order-delivery-box">
          <DeliveryProgress :status="order.delivery.status" compact />
          <div class="order-delivery-state">
            <span class="status-pill" :class="deliveryPill">
              {{ deliveryStatusLabel }}
            </span>
            <a
              v-if="order.delivery.trackingUrl"
              class="text-action"
              :href="order.delivery.trackingUrl"
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink :size="14" aria-hidden="true" />
              Acompanhar entrega
            </a>
          </div>
          <p v-if="courierLabel" class="order-courier">
            <Truck :size="15" aria-hidden="true" />
            <span>
              <b>{{ order.delivery?.courierName }}</b>
              · {{ courierLabel }}
            </span>
          </p>
        </div>
      </section>

      <section v-if="order.notes" class="order-block">
        <h3>Observações</h3>
        <p class="order-note">{{ order.notes }}</p>
      </section>
    </div>

    <div class="order-details">
      <button
        class="order-details-toggle"
        type="button"
        :aria-expanded="expanded"
        :aria-controls="`order-detail-${order._id} order-extra-${order._id}`"
        @click="expanded = !expanded"
      >
        <ChevronDown :size="15" aria-hidden="true" />
        {{ expanded ? 'Ocultar detalhes' : 'Ver detalhes' }}
      </button>
      <div :id="`order-extra-${order._id}`" class="order-details-extra" :class="{ open: expanded }">
        <div class="order-details-line">
          <span>ID do pedido:</span>
          <code>{{ order._id }}</code>
          <CopyButton
            compact
            :value="order._id"
            label="Copiar ID do pedido"
            toast="ID do pedido copiado."
            :size="14"
          />
        </div>
        <div v-if="showPhone" class="order-details-line">
          <span>Telefone:</span>
          <b>{{ formattedPhone }}</b>
          <CopyButton
            compact
            :value="formattedPhone"
            label="Copiar telefone do cliente"
            toast="Telefone copiado."
            :size="14"
          />
        </div>
        <div class="order-details-line">
          <span>Recebido em:</span>
          <b>{{ createdLabel }}</b>
        </div>
        <div v-if="confirmedLabel" class="order-details-line">
          <span>Confirmado em:</span>
          <b>{{ confirmedLabel }}</b>
        </div>
        <div v-if="completedLabel" class="order-details-line">
          <span>Finalizado em:</span>
          <b>{{ completedLabel }}</b>
        </div>
        <div v-if="canceledLabel" class="order-details-line">
          <span>Cancelado em:</span>
          <b>{{ canceledLabel }}</b>
        </div>
        <div v-if="scheduledLabel" class="order-details-line">
          <span>Horário agendado:</span>
          <b>{{ scheduledLabel }}</b>
        </div>
        <div v-if="hasTotals" class="order-totals">
          <span>
            Pedido:
            <strong>{{ money(order.orderValueCents || 0) }}</strong>
          </span>
          <span v-if="order.fulfillment === 'DELIVERY'">
            Entrega:
            <strong>
              {{ order.deliveryFeeWaived ? 'Isenta' : money(order.deliveryFeeCents || 0) }}
            </strong>
          </span>
          <span>
            Total:
            <strong>{{ money(order.totalCents || 0) }}</strong>
          </span>
        </div>
      </div>
    </div>

    <p v-if="order.status === 'CANCELED' && order.cancelReason" class="order-cancel-note">
      <strong>Motivo do cancelamento:</strong>
      {{ order.cancelReason }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CheckCircle2,
  Clock3,
  LayoutList,
  LoaderCircle,
  Package,
  PackageCheck,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import OrderCard from '@/components/orders/OrderCard.vue';
import OrderConfirmDialog from '@/components/orders/OrderConfirmDialog.vue';
import OrderCancelDialog from '@/components/orders/OrderCancelDialog.vue';
import OrderDeleteDialog from '@/components/orders/OrderDeleteDialog.vue';
import OrderDeliveryDialog from '@/components/orders/OrderDeliveryDialog.vue';
import OrderEditDialog from '@/components/orders/OrderEditDialog.vue';
import type { Order, OrderInput, OrderStatus } from '@/types/orders';

const {
  orders,
  ordersLoading,
  ordersError,
  ordersStatus,
  ordersSearch,
  ordersCursor,
  orderSavingId,
  loadOrders,
  setOrdersStatus,
  scheduleOrderSearch,
  openOrderChat,
  confirmOrder,
  cancelOrder,
  completeOrder,
  deleteOrder,
  quoteOrder,
  confirmPayment,
  requestDelivery,
  refreshDelivery,
  cancelOrderDelivery,
  updateOrder,
  setPage,
} = useAppContext();

const filters: { value: OrderStatus | ''; label: string; icon: typeof Clock3 }[] = [
  { value: '', label: 'Todos', icon: LayoutList },
  { value: 'AWAITING_REVIEW', label: 'Aguardando', icon: Clock3 },
  { value: 'CONFIRMED', label: 'Confirmados', icon: CheckCircle2 },
  { value: 'COMPLETED', label: 'Finalizados', icon: PackageCheck },
  { value: 'CANCELED', label: 'Cancelados', icon: XCircle },
];

const confirmTarget = ref<Order | null>(null);
const cancelTarget = ref<Order | null>(null);
const deleteTarget = ref<Order | null>(null);
const deliveryTarget = ref<Order | null>(null);
const editTarget = ref<Order | null>(null);

const hasFilters = computed(() => !!ordersSearch.value.trim() || ordersStatus.value !== '');

const emptyMessage = computed(() => {
  if (ordersSearch.value.trim()) return 'Nenhum pedido encontrado para essa busca.';
  if (ordersStatus.value === 'AWAITING_REVIEW') return 'Nenhum pedido aguardando revisão.';
  if (ordersStatus.value === 'CONFIRMED') return 'Nenhum pedido confirmado.';
  if (ordersStatus.value === 'COMPLETED') return 'Nenhum pedido finalizado.';
  if (ordersStatus.value === 'CANCELED') return 'Nenhum pedido cancelado.';
  return 'Nenhum pedido recebido ainda.';
});

function clearSearch() {
  ordersSearch.value = '';
  loadOrders().catch(() => {});
}

function clearFilters() {
  ordersStatus.value = '';
  ordersSearch.value = '';
  loadOrders().catch(() => {});
}

async function onConfirm(payload: {
  notify: boolean;
  orderValueCents: number;
  paymentConfirmed: boolean;
  waiveDeliveryFee: boolean;
  chargeCustomer: boolean;
}) {
  if (!confirmTarget.value) return;
  const done = await confirmOrder(confirmTarget.value, payload);
  if (done) confirmTarget.value = null;
}

async function onCancel(payload: { notify: boolean; reason: string }) {
  if (!cancelTarget.value) return;
  const done = await cancelOrder(cancelTarget.value, payload);
  if (done) cancelTarget.value = null;
}

async function onRequestDelivery(weightKg: number) {
  if (!deliveryTarget.value) return;
  const done = await requestDelivery(deliveryTarget.value, weightKg);
  if (done) deliveryTarget.value = null;
}

async function onDelete() {
  if (!deleteTarget.value) return;
  const done = await deleteOrder(deleteTarget.value);
  if (done) deleteTarget.value = null;
}

async function onSave(input: OrderInput) {
  if (!editTarget.value) return;
  const updated = await updateOrder(editTarget.value, input);
  if (updated) editTarget.value = null;
}
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="screen-toolbar">
        <div class="screen-search">
          <Search :size="17" aria-hidden="true" />
          <input
            class="field"
            type="search"
            placeholder="Buscar por número, ID, cliente, telefone, item ou endereço"
            aria-label="Buscar pedidos"
            v-model="ordersSearch"
            @input="scheduleOrderSearch"
          />
          <button
            v-if="ordersSearch"
            class="search-clear"
            type="button"
            aria-label="Limpar busca"
            @click="clearSearch"
          >
            <X :size="16" aria-hidden="true" />
          </button>
        </div>
        <button
          class="btn btn-soft btn-icon"
          type="button"
          :disabled="ordersLoading"
          :aria-busy="ordersLoading"
          aria-label="Atualizar pedidos"
          title="Atualizar pedidos"
          @click="loadOrders()"
        >
          <LoaderCircle v-if="ordersLoading" :size="18" class="spin" aria-hidden="true" />
          <RefreshCw v-else :size="18" aria-hidden="true" />
        </button>
      </div>

      <div class="filter-scroll" role="group" aria-label="Filtrar pedidos por status">
        <button
          v-for="item in filters"
          :key="item.value || 'all'"
          class="filter-chip"
          type="button"
          :class="{ active: ordersStatus === item.value }"
          :aria-pressed="ordersStatus === item.value"
          :disabled="ordersLoading"
          @click="setOrdersStatus(item.value)"
        >
          <component :is="item.icon" :size="14" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </div>

      <p v-if="ordersError" class="panel p-5 order-error" role="alert">
        {{ ordersError }}
        <button class="text-action ml-2" type="button" @click="loadOrders()">
          Tentar novamente
        </button>
      </p>

      <div
        v-if="ordersLoading && !orders.length"
        class="space-y-3"
        role="status"
        aria-label="Carregando pedidos"
      >
        <div v-for="index in 3" :key="index" class="skeleton-card"></div>
      </div>

      <div v-else-if="!orders.length && !ordersError" class="panel empty-state">
        <Package :size="34" aria-hidden="true" />
        <p>{{ emptyMessage }}</p>
        <p class="help-text">
          {{
            hasFilters
              ? 'Ajuste a busca ou os filtros para ver outros pedidos.'
              : 'Quando a IA registrar um pedido, ele aparece aqui para revisão e confirmação.'
          }}
        </p>
        <div class="empty-state-actions">
          <button v-if="hasFilters" class="btn btn-soft" type="button" @click="clearFilters">
            <X :size="16" aria-hidden="true" />
            Limpar filtros
          </button>
          <button v-else class="btn btn-soft" type="button" @click="loadOrders()">
            <RefreshCw :size="16" aria-hidden="true" />
            Atualizar
          </button>
        </div>
      </div>

      <OrderCard
        v-for="order in orders"
        :key="order._id"
        :order="order"
        :saving="orderSavingId === order._id"
        class="mb-3"
        @open-chat="openOrderChat(order)"
        @edit="editTarget = order"
        @confirm="confirmTarget = order"
        @cancel="cancelTarget = order"
        @delete="deleteTarget = order"
        @complete="completeOrder(order)"
        @quote="quoteOrder(order)"
        @payment="confirmPayment(order)"
        @payments="setPage('payments')"
        @request-delivery="deliveryTarget = order"
        @refresh-delivery="refreshDelivery(order)"
        @cancel-delivery="cancelOrderDelivery(order)"
      />

      <div v-if="ordersCursor !== null && orders.length" class="flex justify-center mt-4">
        <button
          class="btn btn-soft"
          type="button"
          :disabled="ordersLoading"
          :aria-busy="ordersLoading"
          @click="loadOrders(true)"
        >
          <LoaderCircle v-if="ordersLoading" :size="17" class="spin" />
          <RefreshCw v-else :size="17" />
          {{ ordersLoading ? 'Carregando…' : 'Carregar mais' }}
        </button>
      </div>
    </div>

    <OrderConfirmDialog
      v-if="confirmTarget"
      :order="confirmTarget"
      :loading="!!orderSavingId"
      @close="confirmTarget = null"
      @confirm="onConfirm"
    />
    <OrderCancelDialog
      v-if="cancelTarget"
      :order="cancelTarget"
      :loading="!!orderSavingId"
      @close="cancelTarget = null"
      @cancel="onCancel"
    />
    <OrderDeliveryDialog
      v-if="deliveryTarget"
      :order="deliveryTarget"
      :loading="!!orderSavingId"
      @close="deliveryTarget = null"
      @request="onRequestDelivery"
    />
    <OrderDeleteDialog
      v-if="deleteTarget"
      :order="deleteTarget"
      :loading="!!orderSavingId"
      @close="deleteTarget = null"
      @delete="onDelete"
    />
    <OrderEditDialog
      v-if="editTarget"
      :key="editTarget._id"
      :order="editTarget"
      :loading="!!orderSavingId"
      @close="editTarget = null"
      @save="onSave"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ChevronDown,
  LoaderCircle,
  PackagePlus,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import NewDeliveryDialog from '@/components/delivery/NewDeliveryDialog.vue';
import DeliveryCard from '@/components/delivery/DeliveryCard.vue';
import {
  deliveryStatusLabels as statusLabels,
  deliveryStatusPills as statusPills,
  deliveryStatusTones as statusTones,
} from '@/constants/deliveryStatus';
import { formatOrderItem } from '@/utils/orderItems';
import type { DeliveryRow } from '@/types/deliveries';
import type { DeliveryItem, StandaloneDelivery } from '@/types/orders';

const {
  deliveries,
  deliveriesLoading,
  deliveriesError,
  deliveriesSearch,
  deliveriesStatusFilter,
  standaloneDeliveries,
  standaloneRefreshingId,
  orderSavingId,
  refreshStandaloneDelivery,
  cancelStandaloneDelivery,
  deleteStandaloneDelivery,
  refreshDelivery,
  cancelOrderDelivery,
  loadDeliveries,
  openOrderSearch,
  formatWhatsappPhone,
  navOrdersEnabled,
} = useAppContext();

const newDeliveryOpen = ref(false);
const search = deliveriesSearch;
const statusFilter = deliveriesStatusFilter;
const visibleLimit = ref(10);

const statusOptions = [
  { value: 'all', label: 'Todos' },
  { value: 'waiting', label: 'Aguardando' },
  { value: 'pickup', label: 'Coletando' },
  { value: 'in_transit', label: 'Em rota' },
  { value: 'delivered', label: 'Entregues' },
  { value: 'canceled', label: 'Canceladas' },
  { value: 'quote', label: 'Cotações' },
];

function formatAddress(address?: Record<string, string> | null) {
  if (!address) return '';
  return [
    [address.street, address.number].filter(Boolean).join(', '),
    address.complement,
    address.neighborhood,
    [address.city, address.state].filter(Boolean).join('/'),
  ]
    .filter(Boolean)
    .join(', ');
}

function rowGroup(status: string) {
  if (status === 'requested' || status === 'pending') return 'waiting';
  return status;
}

function orderDetail(order: DeliveryItem) {
  const items = (order.items || [])
    .map((item) => formatOrderItem(item, { includeNotes: false }))
    .filter(Boolean)
    .join(' · ');
  return items || String(order.summary || '').split('\n')[0] || '';
}

const rows = computed<DeliveryRow[]>(() => {
  const result: DeliveryRow[] = [];
  for (const order of deliveries.value as DeliveryItem[]) {
    const status = order.delivery?.status || 'quote';
    const phone = String(order.chatId || '')
      .split('@')[0]
      .trim();
    result.push({
      key: `order-${order._id}`,
      kind: 'order',
      kindLabel: 'Pedido',
      raw: order,
      id: order._id,
      number: order.number ? String(order.number) : order._id.slice(-6),
      status,
      group: rowGroup(status),
      statusLabel: statusLabels[status] || status,
      statusPill: statusPills[status] || '',
      tone: statusTones[status] || 'waiting',
      customer: order.contactName?.trim() || formatWhatsappPhone(phone) || 'Cliente',
      phone: phone && order.contactName?.trim() ? formatWhatsappPhone(phone) : '',
      detail: orderDetail(order),
      address: formatAddress(order.address),
      fee: order.deliveryFeeCents || order.quote?.feeCents,
      delivery: order.delivery,
      createdAt: order.createdAt,
    });
  }
  for (const delivery of standaloneDeliveries.value as StandaloneDelivery[]) {
    const status = delivery.status;
    result.push({
      key: `delivery-${delivery._id}`,
      kind: 'standalone',
      kindLabel: 'Avulsa',
      raw: delivery,
      id: delivery._id,
      number: delivery.number ? String(delivery.number) : delivery._id.slice(-6),
      status,
      group: rowGroup(status),
      statusLabel: statusLabels[status] || status,
      statusPill: statusPills[status] || '',
      tone: statusTones[status] || 'waiting',
      customer: delivery.recipientName?.trim() || 'Destinatário',
      phone: delivery.recipientPhone ? formatWhatsappPhone(delivery.recipientPhone) : '',
      detail: delivery.packageDescription || '',
      address: formatAddress(delivery.dropoffAddress as Record<string, string> | undefined),
      fee: delivery.quote?.feeCents,
      delivery: delivery,
      createdAt: delivery.createdAt || delivery.requestedAt,
    });
  }
  return result
    .filter((row) => statusFilter.value === 'all' || row.group === statusFilter.value)
    .filter((row) => {
      const query = search.value.trim().toLowerCase();
      if (!query) return true;
      const raw = row.raw as any;
      return [
        row.kindLabel,
        row.id,
        row.number,
        row.customer,
        row.phone,
        row.detail,
        row.address,
        row.statusLabel,
        raw.delivery?.courierName,
        raw.delivery?.courierVehicle,
        raw.delivery?.courierPlate,
        raw.courierName,
        raw.courierVehicle,
        raw.courierPlate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
});

const hasFilters = computed(() => !!search.value.trim() || statusFilter.value !== 'all');
const visibleRows = computed(() => rows.value.slice(0, visibleLimit.value));
const hasMoreRows = computed(() => rows.value.length > visibleLimit.value);

watch([search, statusFilter], () => (visibleLimit.value = 10));

function clearFilters() {
  search.value = '';
  statusFilter.value = 'all';
}

async function refreshRow(row: DeliveryRow) {
  if (row.kind === 'order') {
    await refreshDelivery(row.raw as any);
    await loadDeliveries();
  } else {
    await refreshStandaloneDelivery(row.raw as StandaloneDelivery);
  }
}

async function cancelRow(row: DeliveryRow) {
  if (row.kind === 'order') {
    await cancelOrderDelivery(row.raw as any);
    await loadDeliveries();
  } else {
    await cancelStandaloneDelivery(row.raw as StandaloneDelivery);
  }
}

async function deleteRow(row: DeliveryRow) {
  if (row.kind === 'standalone') await deleteStandaloneDelivery(row.raw as StandaloneDelivery);
}

function openOrder(row: DeliveryRow) {
  openOrderSearch(row.number || row.id);
}

function rowBusy(row: DeliveryRow) {
  return row.kind === 'order'
    ? orderSavingId.value === row.raw._id
    : standaloneRefreshingId.value === row.raw._id;
}

const someSaving = computed(() => !!orderSavingId.value || !!standaloneRefreshingId.value);
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="screen-toolbar delivery-toolbar">
        <div class="screen-search">
          <Search :size="17" aria-hidden="true" />
          <input
            class="field"
            type="search"
            v-model="search"
            placeholder="Buscar por número, nome, telefone, endereço ou entregador"
            aria-label="Buscar entregas"
          />
          <button
            v-if="search"
            class="search-clear"
            type="button"
            aria-label="Limpar busca"
            @click="search = ''"
          >
            <X :size="16" aria-hidden="true" />
          </button>
        </div>
        <div class="screen-actions">
          <button
            class="btn btn-soft btn-icon"
            type="button"
            :disabled="deliveriesLoading"
            :aria-busy="deliveriesLoading"
            aria-label="Atualizar entregas"
            title="Atualizar entregas"
            @click="loadDeliveries"
          >
            <LoaderCircle v-if="deliveriesLoading" :size="18" class="spin" aria-hidden="true" />
            <RefreshCw v-else :size="18" aria-hidden="true" />
            <span class="delivery-refresh-label">Atualizar</span>
          </button>
          <button class="btn" type="button" @click="newDeliveryOpen = true">
            <PackagePlus :size="17" aria-hidden="true" />
            Nova entrega
          </button>
        </div>
      </div>

      <div class="filter-scroll" role="group" aria-label="Filtrar entregas por status">
        <button
          v-for="option in statusOptions"
          :key="option.value"
          class="filter-chip"
          type="button"
          :class="{ active: statusFilter === option.value }"
          :aria-pressed="statusFilter === option.value"
          @click="statusFilter = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <p v-if="deliveriesError" class="panel p-5 order-error" role="alert">
        {{ deliveriesError }}
        <button class="text-action ml-2" type="button" @click="loadDeliveries">
          Tentar novamente
        </button>
      </p>

      <div
        v-if="deliveriesLoading && !rows.length"
        class="space-y-3"
        role="status"
        aria-label="Carregando entregas"
      >
        <div v-for="index in 3" :key="index" class="skeleton-card"></div>
      </div>

      <div v-else-if="!rows.length && !deliveriesError" class="panel empty-state">
        <Truck :size="34" aria-hidden="true" />
        <p>
          {{
            hasFilters ? 'Nenhuma entrega encontrada com esses filtros.' : 'Nenhuma entrega ainda.'
          }}
        </p>
        <p class="help-text">
          {{
            hasFilters
              ? 'Ajuste a busca ou os filtros para ver outras entregas.'
              : 'Crie uma entrega avulsa ou confirme um pedido de entrega para acompanhar aqui.'
          }}
        </p>
        <div class="empty-state-actions">
          <button v-if="hasFilters" class="btn btn-soft" type="button" @click="clearFilters">
            <X :size="16" aria-hidden="true" />
            Limpar filtros
          </button>
          <button v-else class="btn" type="button" @click="newDeliveryOpen = true">
            <PackagePlus :size="16" aria-hidden="true" />
            Nova entrega
          </button>
        </div>
      </div>

      <div v-else class="delivery-unified-list">
        <DeliveryCard
          v-for="row in visibleRows"
          :key="row.key"
          :row="row"
          :busy="rowBusy(row)"
          :disabled="someSaving"
          :orders-enabled="navOrdersEnabled"
          @refresh="refreshRow(row)"
          @cancel="cancelRow(row)"
          @delete="deleteRow(row)"
          @order="openOrder(row)"
        />
      </div>

      <div v-if="hasMoreRows" class="flex justify-center mt-4">
        <button class="btn btn-soft" type="button" @click="visibleLimit += 10">
          <ChevronDown :size="17" aria-hidden="true" />
          Mostrar mais entregas
        </button>
      </div>

      <NewDeliveryDialog
        v-if="newDeliveryOpen"
        @close="newDeliveryOpen = false"
        @created="newDeliveryOpen = false"
      />
    </div>
  </section>
</template>

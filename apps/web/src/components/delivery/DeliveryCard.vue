<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Ban,
  ExternalLink,
  LoaderCircle,
  MapPin,
  MoreHorizontal,
  Package,
  RefreshCw,
  Trash2,
  Truck,
} from 'lucide-vue-next';
import CopyButton from '@/components/common/CopyButton.vue';
import MoreActionsSheet from '@/components/common/MoreActionsSheet.vue';
import DeliveryProgress from '@/components/delivery/DeliveryProgress.vue';
import { useAppContext } from '@/composables/appContext';
import { copyText } from '@/utils/clipboard';
import type { DeliveryRow } from '@/types/deliveries';
import type { ActionSheetItem } from '@/types/ui';

const props = defineProps<{
  row: DeliveryRow;
  busy: boolean;
  disabled: boolean;
  ordersEnabled: boolean;
}>();
const emit = defineEmits<{
  (event: 'refresh'): void;
  (event: 'cancel'): void;
  (event: 'delete'): void;
  (event: 'order'): void;
}>();

const { showToast } = useAppContext();
const sheetOpen = ref(false);

const activeStatuses = ['requested', 'pending', 'pickup', 'in_transit'];

function isActive() {
  return activeStatuses.includes(props.row.status);
}

function money(cents?: number | null) {
  if (cents === null || cents === undefined) return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

function dateLabel(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const primaryKey = computed(() => {
  if (isActive()) return props.row.delivery?.trackingUrl ? 'tracking' : 'refresh';
  if (props.row.status === 'delivered' && props.row.delivery?.trackingUrl) return 'tracking';
  if (props.row.kind === 'order' && props.ordersEnabled) return 'order';
  return '';
});

function runPrimary() {
  if (primaryKey.value === 'refresh') return emit('refresh');
  if (primaryKey.value === 'order') return emit('order');
}

const sheetActions = computed<ActionSheetItem[]>(() => {
  const items: ActionSheetItem[] = [];
  if (isActive() && primaryKey.value !== 'refresh')
    items.push({ key: 'refresh', label: 'Atualizar status', icon: RefreshCw });
  if (props.row.kind === 'order' && props.ordersEnabled && primaryKey.value !== 'order')
    items.push({ key: 'order', label: 'Ver pedido', icon: Package });
  items.push({
    key: 'copy-id',
    label: props.row.kind === 'order' ? 'Copiar ID do pedido' : 'Copiar ID da entrega',
    icon: Package,
  });
  if (props.row.address)
    items.push({ key: 'copy-address', label: 'Copiar endereço', icon: MapPin });
  if (isActive()) items.push({ key: 'cancel', label: 'Cancelar entrega', icon: Ban, danger: true });
  if (props.row.kind === 'standalone' && ['delivered', 'canceled'].includes(props.row.status))
    items.push({ key: 'delete', label: 'Excluir histórico', icon: Trash2, danger: true });
  return items;
});

const sheetTitle = computed(() => `Ações da entrega #${props.row.number}`);
const courierDetails = computed(() =>
  [props.row.delivery?.courierVehicle, props.row.delivery?.courierPlate]
    .filter(Boolean)
    .join(' · '),
);

async function onSheetSelect(key: string) {
  sheetOpen.value = false;
  if (key === 'refresh') return emit('refresh');
  if (key === 'cancel') return emit('cancel');
  if (key === 'delete') return emit('delete');
  if (key === 'order') return emit('order');
  if (key === 'copy-id') {
    const ok = await copyText(props.row.id);
    showToast(
      ok ? 'success' : 'error',
      ok ? 'ID copiado.' : 'Não foi possível copiar. Tente novamente.',
    );
    return;
  }
  if (key === 'copy-address') {
    const ok = await copyText(props.row.address);
    showToast(
      ok ? 'success' : 'error',
      ok ? 'Endereço copiado.' : 'Não foi possível copiar. Tente novamente.',
    );
  }
}
</script>

<template>
  <article class="panel delivery-row" :class="'tone-' + row.tone">
    <header class="delivery-row-head">
      <div>
        <div class="delivery-row-title">
          <span class="status-pill" :class="row.statusPill">{{ row.statusLabel }}</span>
          <span class="kind-pill">{{ row.kindLabel }}</span>
          <span class="order-id">
            <span class="order-id-label">#{{ row.number }}</span>
            <CopyButton
              compact
              :value="row.number"
              label="Copiar número da entrega"
              toast="Número copiado."
              :size="14"
            />
          </span>
        </div>
        <p class="delivery-row-customer">
          <span>{{ row.customer }}</span>
          <small v-if="row.phone">{{ row.phone }}</small>
        </p>
      </div>
      <div class="order-head-side">
        <strong v-if="row.fee" class="delivery-row-fee">{{ money(row.fee) }}</strong>
        <small class="order-created">{{ dateLabel(row.createdAt) }}</small>
      </div>
    </header>

    <div class="delivery-row-body">
      <div v-if="row.delivery?.status" class="delivery-progress-wrap">
        <DeliveryProgress :status="row.delivery.status" />
      </div>
      <p v-else class="delivery-row-package">
        {{
          row.fee
            ? 'Cotação pronta. A entrega ainda não foi solicitada.'
            : 'Aguardando cotação de entrega.'
        }}
      </p>

      <p v-if="row.detail" class="delivery-row-package">{{ row.detail }}</p>

      <div v-if="row.address" class="order-address-row">
        <p class="order-address-line">
          <MapPin :size="15" aria-hidden="true" />
          <CopyButton
            compact
            :value="row.address"
            label="Copiar endereço da entrega"
            toast="Endereço copiado."
            :size="14"
          />
          <span>{{ row.address }}</span>
        </p>
      </div>

      <div
        v-if="
          row.delivery?.courierName || row.delivery?.courierVehicle || row.delivery?.courierPlate
        "
        class="order-courier"
      >
        <Truck :size="15" aria-hidden="true" />
        <span>
          <b>{{ row.delivery.courierName || 'Entregador' }}</b>
          <template v-if="courierDetails">· {{ courierDetails }}</template>
        </span>
      </div>

      <div class="delivery-row-meta">
        <span v-if="row.delivery?.updatedAt">
          Atualizado em {{ dateLabel(row.delivery.updatedAt) }}
        </span>
        <span v-if="row.raw.cancelReason">Motivo: {{ row.raw.cancelReason }}</span>
      </div>
    </div>

    <footer class="delivery-row-actions">
      <a
        v-if="primaryKey === 'tracking'"
        class="btn card-primary"
        :href="row.delivery?.trackingUrl || undefined"
        target="_blank"
        rel="noreferrer"
      >
        <ExternalLink :size="17" aria-hidden="true" />
        Acompanhar
      </a>
      <button
        v-else-if="primaryKey === 'refresh'"
        class="btn card-primary"
        type="button"
        :disabled="busy || disabled"
        :aria-busy="busy"
        @click="runPrimary"
      >
        <LoaderCircle v-if="busy" :size="17" class="spin" aria-hidden="true" />
        <RefreshCw v-else :size="17" aria-hidden="true" />
        Atualizar
      </button>
      <button
        v-else-if="primaryKey === 'order'"
        class="btn card-primary"
        type="button"
        @click="runPrimary"
      >
        <Package :size="17" aria-hidden="true" />
        Ver pedido
      </button>
      <button
        class="card-more"
        type="button"
        :disabled="busy"
        :aria-label="`Mais ações da entrega #${row.number}`"
        aria-haspopup="dialog"
        @click="sheetOpen = true"
      >
        <MoreHorizontal :size="20" aria-hidden="true" />
      </button>
    </footer>

    <MoreActionsSheet
      :open="sheetOpen"
      :title="sheetTitle"
      :items="sheetActions"
      @close="sheetOpen = false"
      @select="onSheetSelect"
    />
  </article>
</template>

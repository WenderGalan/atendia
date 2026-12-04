<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, Package, Truck } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import {
  deliveryStatusLabels,
  deliveryStatusPills,
  isActiveDeliveryStatus,
} from '@/constants/deliveryStatus';
import type { HomeDeliveryPreview } from '@/types/analytics';

const props = defineProps<{ delivery: HomeDeliveryPreview }>();
defineEmits<{ (event: 'open'): void }>();

const { formatWhatsappPhone } = useAppContext();

const numberLabel = computed(() =>
  props.delivery.number ? `#${props.delivery.number}` : `#${props.delivery.id.slice(-6)}`,
);
const customer = computed(
  () =>
    props.delivery.customerName?.trim() ||
    formatWhatsappPhone(props.delivery.phone) ||
    'Destinatário',
);
const statusLabel = computed(
  () => deliveryStatusLabels[props.delivery.status] || props.delivery.status,
);
const statusPill = computed(() => deliveryStatusPills[props.delivery.status] || '');
const active = computed(() => isActiveDeliveryStatus(props.delivery.status));
const updatedLabel = computed(() => {
  const date = new Date(props.delivery.updatedAt || props.delivery.createdAt);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
});
</script>

<template>
  <button
    type="button"
    class="queue-row"
    :aria-label="`${numberLabel}, ${customer}, ${statusLabel}. Abrir entrega.`"
    @click="$emit('open')"
  >
    <span class="queue-row-icon" aria-hidden="true">
      <Truck v-if="delivery.kind === 'standalone'" :size="19" />
      <Package v-else :size="19" />
    </span>
    <span class="queue-row-main">
      <span class="queue-row-head">
        <strong>{{ numberLabel }}</strong>
        <span class="queue-row-customer">{{ customer }}</span>
      </span>
      <span class="queue-row-detail">{{ delivery.detail || 'Entrega sem descrição' }}</span>
      <span class="queue-row-meta">
        <Truck :size="13" aria-hidden="true" />
        {{ active ? 'Em andamento' : statusLabel }}
        <template v-if="updatedLabel">· {{ updatedLabel }}</template>
      </span>
    </span>
    <span class="queue-row-side">
      <span class="status-pill" :class="statusPill">{{ statusLabel }}</span>
      <ChevronRight :size="18" class="queue-row-chevron" aria-hidden="true" />
    </span>
  </button>
</template>

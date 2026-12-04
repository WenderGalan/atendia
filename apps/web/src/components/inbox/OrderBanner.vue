<script setup lang="ts">
import { computed } from 'vue';
import { CheckCheck, CheckCircle2, ClipboardList, Package, XCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

const props = defineProps<{
  order: {
    _id: string;
    number?: number;
    status: 'AWAITING_REVIEW' | 'CONFIRMED' | 'COMPLETED' | 'CANCELED';
    summary: string;
    createdAt: string;
  };
}>();

const { setPage } = useAppContext();

const awaiting = computed(() => props.order.status === 'AWAITING_REVIEW');
const canceled = computed(() => props.order.status === 'CANCELED');
const completed = computed(() => props.order.status === 'COMPLETED');
const label = computed(() =>
  awaiting.value
    ? 'Pedido aguardando confirmação'
    : canceled.value
      ? 'Pedido cancelado'
      : completed.value
        ? 'Pedido finalizado'
        : 'Pedido confirmado',
);
const summaryLine = computed(() => String(props.order.summary || '').split('\n')[0] || '');
const orderNumber = computed(() =>
  props.order.number ? String(props.order.number) : props.order._id.slice(-6),
);
</script>

<template>
  <div class="order-banner" :class="{ confirmed: !awaiting && !canceled, canceled }">
    <span class="order-banner-icon" aria-hidden="true">
      <Package v-if="awaiting" :size="18" />
      <XCircle v-else-if="canceled" :size="18" />
      <CheckCheck v-else-if="completed" :size="18" />
      <CheckCircle2 v-else :size="18" />
    </span>
    <div class="order-banner-copy">
      <strong>{{ label }} · #{{ orderNumber }}</strong>
      <span v-if="summaryLine">{{ summaryLine }}</span>
    </div>
    <button class="btn btn-soft" type="button" @click="setPage('orders')">
      <ClipboardList :size="16" />
      {{ awaiting ? 'Revisar' : 'Ver pedido' }}
    </button>
  </div>
</template>

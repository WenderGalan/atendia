<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, Clock3, Store, Truck } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { formatOrderScheduledFor } from '@/utils/orderSchedule';
import type { HomeOrderPreview } from '@/types/analytics';

const props = defineProps<{ order: HomeOrderPreview; mode: 'review' | 'dispatch' }>();
defineEmits<{ (event: 'open'): void }>();

const { formatWhatsappPhone, settings } = useAppContext();

const numberLabel = computed(() =>
  props.order.number ? `#${props.order.number}` : `#${props.order._id.slice(-6)}`,
);
const customer = computed(
  () => props.order.contactName?.trim() || formatWhatsappPhone(props.order.chatId) || 'Cliente',
);
const detail = computed(
  () =>
    String(props.order.summary || '')
      .split('\n')[0]
      ?.replace(/^Itens:\s*/i, '')
      .trim() || 'Pedido sem itens detalhados',
);
const schedule = computed(
  () =>
    [
      String(props.order.scheduleText || '').trim(),
      formatOrderScheduledFor(
        props.order.scheduledFor,
        settings.value?.attendantTimeZone || undefined,
      ),
    ]
      .filter(Boolean)
      .join(' · ') || 'Sem horário definido',
);
const fulfillment = computed(() =>
  props.order.fulfillment === 'DELIVERY' ? 'Entrega' : 'Retirada na loja',
);
const status = computed(() =>
  props.order.status === 'CONFIRMED'
    ? { label: 'Confirmado', pill: 'status-confirmed' }
    : { label: 'Aguardando revisão', pill: 'status-pending' },
);
const meta = computed(() =>
  props.mode === 'dispatch' ? `${fulfillment.value} · ${schedule.value}` : schedule.value,
);
</script>

<template>
  <button
    type="button"
    class="queue-row"
    :aria-label="`${numberLabel}, ${customer}, ${status.label}. Abrir pedido.`"
    @click="$emit('open')"
  >
    <span class="queue-row-icon" aria-hidden="true">
      <Truck v-if="order.fulfillment === 'DELIVERY'" :size="19" />
      <Store v-else :size="19" />
    </span>
    <span class="queue-row-main">
      <span class="queue-row-head">
        <strong>{{ numberLabel }}</strong>
        <span class="queue-row-customer">{{ customer }}</span>
      </span>
      <span class="queue-row-detail">{{ detail }}</span>
      <span class="queue-row-meta">
        <Clock3 :size="13" aria-hidden="true" />
        {{ meta }}
      </span>
    </span>
    <span class="queue-row-side">
      <span class="status-pill" :class="status.pill">{{ status.label }}</span>
      <ChevronRight :size="18" class="queue-row-chevron" aria-hidden="true" />
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Check, X } from 'lucide-vue-next';

const props = defineProps<{
  status: 'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';
  compact?: boolean;
}>();

const steps = ['Aguardando', 'Coletando', 'Em rota', 'Entregue'];
const active = computed(() => {
  if (props.status === 'delivered') return 3;
  if (props.status === 'in_transit') return 2;
  if (props.status === 'pickup') return 1;
  return 0;
});
const canceled = computed(() => props.status === 'canceled');
</script>

<template>
  <div class="delivery-progress" :class="{ compact, canceled }">
    <div v-if="canceled" class="delivery-progress-canceled">
      <X :size="14" />
      Entrega cancelada
    </div>
    <template v-else>
      <div
        v-for="(step, index) in steps"
        :key="step"
        class="delivery-progress-step"
        :class="{
          done: index < active || (status === 'delivered' && index === active),
          current: index === active && status !== 'delivered',
        }"
      >
        <span class="delivery-progress-dot" aria-hidden="true">
          <Check v-if="index < active" :size="11" />
          <span v-else>{{ index + 1 }}</span>
        </span>
        <small>{{ step }}</small>
      </div>
    </template>
  </div>
</template>

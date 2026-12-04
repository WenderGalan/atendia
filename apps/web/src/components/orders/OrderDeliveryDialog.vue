<script setup lang="ts">
import { computed, ref } from 'vue';
import { LoaderCircle, Truck, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import type { Order } from '@/types/orders';

const props = defineProps<{ order: Order; loading: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'request', weightKg: number): void;
}>();

const { settings } = useAppContext();
const weight = ref(props.order.packageWeightKg || 1);
const safeWeight = computed(() =>
  Number.isFinite(Number(weight.value)) ? Number(weight.value) : 0,
);
const canRequest = computed(() => safeWeight.value > 0 && safeWeight.value <= 20 && !props.loading);
const fee = computed(() =>
  props.order.quote
    ? new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: props.order.quote.currency || 'BRL',
      }).format(props.order.quote.feeCents / 100)
    : '—',
);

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
        aria-labelledby="order-delivery-title"
      >
        <div class="conversation-state-header">
          <h2 id="order-delivery-title">
            <span class="confirm-dialog-icon" aria-hidden="true">
              <Truck :size="18" />
            </span>
            Solicitar entrega
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar solicitação de entrega"
            :disabled="loading"
            @click="close"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="conversation-state-text">
          A Uber fará a coleta na loja e a entrega no endereço do pedido. Confirme o peso do pacote.
        </p>
        <div class="order-confirm-summary">
          <span>Resumo registrado</span>
          <p class="whitespace-pre-line">{{ order.summary }}</p>
        </div>
        <div class="order-delivery-form">
          <div>
            <label class="label" for="order-package-weight">Peso do pacote (kg)</label>
            <input
              id="order-package-weight"
              class="field"
              type="number"
              min="0.1"
              max="20"
              step="0.1"
              v-model.number="weight"
              :disabled="loading"
            />
            <p v-if="safeWeight > 20" class="field-error" role="alert">
              O peso máximo por volume é 20 kg.
            </p>
          </div>
          <div class="order-delivery-fee">
            <span>Entrega</span>
            <strong>{{ fee }}</strong>
          </div>
        </div>
        <p v-if="String(settings?.storeAddress?.city || '').trim()" class="help-text">
          Coleta em {{ settings?.storeAddress?.city }}.
        </p>
        <div class="conversation-state-actions order-cancel-actions">
          <button class="btn btn-light" type="button" :disabled="loading" @click="close">
            <X :size="17" />
            Voltar
          </button>
          <button
            class="btn"
            type="button"
            :disabled="!canRequest"
            :aria-busy="loading"
            @click="emit('request', safeWeight)"
          >
            <LoaderCircle v-if="loading" :size="17" class="spin" />
            <Truck v-else :size="17" />
            {{ loading ? 'Solicitando…' : 'Solicitar entrega' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { LoaderCircle, Trash2, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import type { Order } from '@/types/orders';

const props = defineProps<{ order: Order; loading: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'delete'): void;
}>();

const { formatWhatsappPhone } = useAppContext();
const simulation = computed(() => props.order.origin === 'simulation');
const phone = computed(() =>
  props.order.chatId === '__simulation__'
    ? 'Simulação local'
    : props.order.contactName?.trim() || formatWhatsappPhone(props.order.chatId),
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
        aria-labelledby="order-delete-title"
      >
        <div class="conversation-state-header">
          <h2 id="order-delete-title">
            <span class="confirm-dialog-icon danger" aria-hidden="true">
              <Trash2 :size="18" />
            </span>
            Excluir pedido
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar exclusão"
            :disabled="loading"
            @click="close"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="conversation-state-text">
          <template v-if="simulation">O pedido de teste será excluído.</template>
          <template v-else>
            O pedido de
            <strong>{{ phone }}</strong>
            será excluído.
          </template>
          Essa ação não pode ser desfeita.
        </p>
        <div class="order-confirm-summary">
          <span>Resumo registrado</span>
          <p class="whitespace-pre-line">{{ order.summary }}</p>
        </div>
        <div class="conversation-state-actions order-cancel-actions">
          <button class="btn btn-light" type="button" :disabled="loading" @click="close">
            <X :size="17" />
            Voltar
          </button>
          <button
            class="btn btn-danger"
            type="button"
            :disabled="loading"
            :aria-busy="loading"
            @click="emit('delete')"
          >
            <LoaderCircle v-if="loading" :size="17" class="spin" />
            <Trash2 v-else :size="17" />
            {{ loading ? 'Excluindo…' : 'Excluir pedido' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

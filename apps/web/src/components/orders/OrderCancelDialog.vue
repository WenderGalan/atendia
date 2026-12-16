<script setup lang="ts">
import { computed, ref } from 'vue';
import { Bell, LoaderCircle, X, XCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { orderCancelReasons } from '@/constants/orderCancelReasons';
import { renderOrderCanceledMessage } from '@/utils/orderMessage';
import type { Order } from '@/types/orders';

const props = defineProps<{ order: Order; loading: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'cancel', payload: { notify: boolean; reason: string }): void;
}>();

const { settings, formatWhatsappPhone } = useAppContext();

const message = computed(() => String(settings.value?.orderCanceledMessage || '').trim());
const reason = ref('');
const previewMessage = computed(() => renderOrderCanceledMessage(message.value, reason.value));
const simulation = computed(() => props.order.origin === 'simulation');
const canNotify = computed(() => !!previewMessage.value);
const notify = ref(!!previewMessage.value && settings.value?.orderCanceledNotifyEnabled !== false);
const orderNumber = computed(() =>
  props.order.number ? String(props.order.number) : props.order._id.slice(-6),
);
const phone = computed(() =>
  props.order.chatId === '__simulation__'
    ? 'Simulação local'
    : props.order.contactName?.trim() || formatWhatsappPhone(props.order.chatId),
);

function toggleReason(option: string) {
  reason.value = reason.value === option ? '' : option;
}

function submit() {
  emit('cancel', { notify: canNotify.value && notify.value, reason: reason.value.trim() });
}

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
        aria-labelledby="order-cancel-title"
      >
        <div class="conversation-state-header">
          <h2 id="order-cancel-title">
            <span class="confirm-dialog-icon danger" aria-hidden="true">
              <XCircle :size="18" />
            </span>
            Cancelar pedido #{{ orderNumber }}
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar cancelamento"
            :disabled="loading"
            @click="close"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="conversation-state-text">
          <template v-if="simulation">O pedido de teste será marcado como cancelado.</template>
          <template v-else>
            O pedido de
            <strong>{{ phone }}</strong>
            será marcado como cancelado.
          </template>
        </p>
        <div class="order-confirm-summary">
          <span>Resumo registrado</span>
          <p class="whitespace-pre-line">{{ order.summary }}</p>
        </div>
        <div class="order-cancel-reasons">
          <label class="label" for="order-cancel-reason">Motivo do cancelamento</label>
          <div class="order-cancel-reason-chips" role="group" aria-label="Motivos frequentes">
            <button
              v-for="option in orderCancelReasons"
              :key="option"
              class="reason-chip"
              type="button"
              :class="{ active: reason === option }"
              :aria-pressed="reason === option"
              :disabled="loading"
              @click="toggleReason(option)"
            >
              {{ option }}
            </button>
          </div>
          <textarea
            id="order-cancel-reason"
            class="field"
            rows="2"
            maxlength="500"
            v-model="reason"
            :disabled="loading"
            placeholder="Digite o motivo ou escolha uma opção acima"
          ></textarea>
        </div>

        <p v-if="simulation" class="help-text mt-4">
          Pedido de teste da simulação: o aviso escolhido aparece somente na conversa de simulação e
          nunca é enviado ao WhatsApp.
        </p>
        <label v-if="canNotify" class="notice-toggle">
          <input
            type="checkbox"
            role="switch"
            :aria-checked="notify"
            v-model="notify"
            :disabled="loading"
          />
          <span>
            <b>{{ simulation ? 'Avisar o cliente' : 'Avisar o cliente pelo WhatsApp' }}</b>
            <small v-if="notify">
              {{
                simulation
                  ? 'O aviso configurado será exibido na simulação.'
                  : 'O cliente recebe a mensagem de cancelamento configurada.'
              }}
            </small>
            <small v-else>
              {{
                simulation
                  ? 'Nenhum aviso será exibido na simulação.'
                  : 'O cliente não será avisado.'
              }}
            </small>
          </span>
        </label>
        <div v-if="notify && previewMessage" class="conversation-state-preview notice-preview">
          <span>
            {{ simulation ? 'Mensagem que aparecerá na simulação' : 'Mensagem que será enviada' }}
          </span>
          <p>{{ previewMessage }}</p>
        </div>
        <p v-else-if="!canNotify" class="help-text">
          {{
            simulation
              ? 'Nenhuma mensagem de cancelamento configurada. O aviso não será exibido na simulação.'
              : 'Nenhuma mensagem de cancelamento configurada. O cliente não será avisado.'
          }}
        </p>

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
            @click="submit"
          >
            <LoaderCircle v-if="loading" :size="17" class="spin" aria-hidden="true" />
            <XCircle v-else :size="17" aria-hidden="true" />
            {{ loading ? 'Cancelando…' : 'Cancelar pedido' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

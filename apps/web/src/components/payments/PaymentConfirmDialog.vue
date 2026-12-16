<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { LoaderCircle, Trash2, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import type { Payment } from '@/types/payments';

const props = defineProps<{ kind: string; payment: Payment; busy: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'confirm', value: { reason: string; acceptRisk: boolean }): void;
}>();
const { showToast } = useAppContext();
const reason = ref('');
const acceptRisk = ref(false);
const title = computed(
  () =>
    ({
      recheck: 'Verificar pagamento agora',
      reissue: 'Gerar novo link',
      'resend-link': 'Reenviar confirmação com link',
      'resend-confirmation': 'Reenviar confirmação de pagamento',
      manual: 'Confirmar pagamento manualmente',
      reverse: 'Desfazer confirmação manual',
      delete: 'Excluir cobrança',
    })[props.kind] || 'Confirmar ação',
);
const hint = computed(
  () =>
    ({
      recheck: 'A aplicação consultará o pagamento diretamente no Mercado Pago.',
      reissue:
        'O link anterior precisa estar expirado e sem pagamento em andamento. O novo link não será enviado automaticamente.',
      'resend-link':
        'Uma mensagem com o link de pagamento será enviada ao cliente pelo WhatsApp. O link não muda.',
      'resend-confirmation':
        'A mensagem configurada de pagamento confirmado será enviada ao cliente pelo WhatsApp.',
      manual:
        'A confirmação manual libera o pedido sem alterar o resultado do Mercado Pago. O motivo ficará registrado. Se o cliente também pagar pelo link, poderá haver cobrança duplicada.',
      reverse:
        'A confirmação manual será desfeita e o pedido voltará a depender do pagamento. O motivo ficará registrado.',
      delete:
        'A cobrança será removida do histórico. Se houver um link aberto, ele será encerrado no Mercado Pago antes da exclusão. ' +
        (props.payment.testEnvironment
          ? 'Neste ambiente de teste, pagamentos já aprovados também podem ser excluídos. '
          : 'Somente cobranças ainda não pagas podem ser excluídas. ') +
        'A exclusão não altera o pedido, não desfaz a confirmação e não estorna valores; mensagens já enviadas ao cliente não serão apagadas.',
    })[props.kind] || '',
);
const needsReason = computed(() => ['manual', 'reverse'].includes(props.kind));
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

watch(
  () => props.payment.id,
  () => {
    reason.value = '';
    acceptRisk.value = false;
  },
);

function submit() {
  if (props.busy) return;
  if (needsReason.value && reason.value.trim().length < 5) {
    showToast('error', 'Informe o motivo com pelo menos 5 caracteres.');
    return;
  }
  if (props.kind === 'manual' && !acceptRisk.value) {
    showToast('error', 'Confirme que entende o risco de cobrança duplicada.');
    return;
  }
  emit('confirm', { reason: reason.value.trim(), acceptRisk: acceptRisk.value });
}
</script>

<template>
  <Teleport to="body">
    <div class="draft-modal-backdrop" style="z-index: 90" @click.self="!busy && emit('close')">
      <div
        class="panel conversation-state-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
      >
        <div class="flex items-start justify-between gap-3">
          <h2 class="font-extrabold text-lg">{{ title }}</h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar"
            :disabled="busy"
            @click="emit('close')"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="help-text mt-2">{{ hint }}</p>
        <p class="mt-3">
          Pedido #{{ payment.orderNumber || payment.orderId.slice(-6) }} ·
          {{ money(payment.amountCents) }}
        </p>
        <label v-if="needsReason" class="label mt-4" for="payment-reason">Motivo</label>
        <textarea
          v-if="needsReason"
          id="payment-reason"
          class="field mt-1"
          rows="3"
          maxlength="500"
          v-model="reason"
          :disabled="busy"
        ></textarea>
        <label v-if="kind === 'manual'" class="settings-toggle mt-3">
          <input type="checkbox" v-model="acceptRisk" :disabled="busy" />
          <span>
            <b>Entendo o risco de cobrança duplicada</b>
            <small>
              O link será encerrado quando possível, mas o Mercado Pago pode confirmar um pagamento
              em andamento. O valor não será liberado duas vezes.
            </small>
          </span>
        </label>
        <div class="flex gap-2 justify-end mt-5">
          <button class="btn btn-light" type="button" :disabled="busy" @click="emit('close')">
            Cancelar
          </button>
          <button
            class="btn"
            :class="{ 'btn-danger': kind === 'delete' }"
            type="button"
            :disabled="busy"
            :aria-busy="busy"
            @click="submit"
          >
            <LoaderCircle v-if="busy" :size="16" class="spin" />
            <Trash2 v-else-if="kind === 'delete'" :size="16" />
            {{ busy ? 'Aguarde…' : kind === 'delete' ? 'Excluir cobrança' : 'Confirmar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

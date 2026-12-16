<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  CreditCard,
  LoaderCircle,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import MoreActionsSheet from '@/components/common/MoreActionsSheet.vue';
import PaymentConfirmDialog from '@/components/payments/PaymentConfirmDialog.vue';
import type { Payment, PaymentState } from '@/types/payments';
import {
  paymentCanCopy as canCopy,
  paymentMenuItems,
  paymentPrimaryAction,
  paymentSettled as settled,
  type PaymentAction,
} from '@/utils/paymentActions';

const { showToast, setPage, settingsSection } = useAppContext();
const items = ref<Payment[]>([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const search = ref('');
const state = ref<PaymentState | ''>('');
const nextCursor = ref<number | null>(0);
const busyId = ref('');
const dialog = ref<{ kind: string; payment: Payment } | null>(null);
const expanded = ref('');
const menuPaymentId = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const filters: { value: PaymentState | ''; label: string }[] = [
  { value: '', label: 'Todas as situações' },
  { value: 'awaiting', label: 'Aguardando pagamento' },
  { value: 'processing', label: 'Em processamento' },
  { value: 'paid', label: 'Pagos' },
  { value: 'paid_manual', label: 'Pagos manualmente' },
  { value: 'expired', label: 'Links expirados' },
  { value: 'review', label: 'Requer revisão' },
  { value: 'refunded', label: 'Estornados' },
  { value: 'charged_back', label: 'Contestados' },
];
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const date = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(value),
      )
    : '—';
const primaryAction = paymentPrimaryAction;
const menuItemsFor = (payment: Payment) =>
  paymentMenuItems(payment, { expanded: expanded.value === payment.id, busy: !!busyId.value });

async function runAction(payment: Payment, action: PaymentAction) {
  switch (action) {
    case 'copy-link':
      await copyLink(payment);
      return;
    case 'details':
      expanded.value = expanded.value === payment.id ? '' : payment.id;
      return;
    case 'resend-link':
    case 'resend-confirmation':
    case 'reissue':
    case 'recheck':
    case 'manual':
    case 'reverse':
    case 'delete':
      openDialog(action, payment);
  }
}

function closeMenu() {
  menuPaymentId.value = '';
}

async function onMenuSelect(payment: Payment, key: string) {
  menuPaymentId.value = '';
  await runAction(payment, key as PaymentAction);
}
const stateClass = (value: string) =>
  ['paid', 'paid_manual'].includes(value)
    ? 'is-paid'
    : ['review', 'refunded', 'partially_refunded', 'charged_back'].includes(value)
      ? 'is-danger'
      : '';

async function request(path: string, options?: RequestInit) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: { ...(options?.body ? { 'Content-Type': 'application/json' } : {}) },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Não foi possível concluir a ação.');
  return body;
}

async function load(reset = true) {
  if (reset) loading.value = true;
  else loadingMore.value = true;
  error.value = '';
  try {
    const query = new URLSearchParams();
    if (state.value) query.set('state', state.value);
    if (search.value.trim()) query.set('search', search.value.trim());
    query.set('cursor', String(reset ? 0 : (nextCursor.value ?? 0)));
    const body = await request(`/payments?${query.toString()}`);
    items.value = reset ? body.items : [...items.value, ...body.items];
    nextCursor.value = body.nextCursor ?? null;
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function scheduleSearch() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void load(), 400);
}

function openDialog(kind: string, payment: Payment) {
  dialog.value = { kind, payment };
}

async function confirmDialog(payload: { reason: string; acceptRisk: boolean }) {
  const current = dialog.value;
  if (!current || busyId.value) return;
  busyId.value = current.payment.id;
  try {
    const paths: Record<string, string> = {
      recheck: 'recheck',
      reissue: 'reissue-link',
      'resend-link': 'resend-link',
      'resend-confirmation': 'resend-confirmation',
      manual: 'manual-confirm',
      reverse: 'manual-reverse',
    };
    const deleting = current.kind === 'delete';
    await request(
      `/payments/${encodeURIComponent(current.payment.id)}${
        deleting ? '' : `/${paths[current.kind]}`
      }`,
      {
        method: deleting ? 'DELETE' : 'POST',
        ...(deleting
          ? {}
          : {
              body: JSON.stringify({
                ...(current.kind === 'manual'
                  ? { acceptRisk: payload.acceptRisk, reason: payload.reason }
                  : {}),
                ...(current.kind === 'reverse' ? { reason: payload.reason } : {}),
              }),
            }),
      },
    );
    const messages: Record<string, string> = {
      recheck: 'Pagamento verificado.',
      reissue: 'Novo link gerado. Envie-o ao cliente quando quiser.',
      'resend-link': 'Mensagem com o link enviada.',
      'resend-confirmation': 'Confirmação de pagamento enviada.',
      manual: 'Pagamento confirmado manualmente.',
      reverse: 'Confirmação manual desfeita.',
      delete: 'Cobrança excluída.',
    };
    showToast('success', messages[current.kind] || 'Ação concluída.');
    dialog.value = null;
    await load();
  } catch (err) {
    showToast('error', (err as Error).message);
  } finally {
    busyId.value = '';
  }
}

async function copyLink(payment: Payment) {
  if (!canCopy(payment)) return;
  try {
    await navigator.clipboard.writeText(payment.checkoutUrl);
    showToast('success', 'Link copiado. Envie-o somente ao cliente do pedido.');
  } catch {
    showToast('error', 'Não foi possível copiar o link.');
  }
}

function openFromNotification() {
  const payment = new URLSearchParams(window.location.search).get('payment');
  if (payment) expanded.value = payment;
}

function openPaymentSettings() {
  settingsSection.value = 'payment';
  setPage('settings');
}

const reloadPayments = () => void load();

onMounted(() => {
  openFromNotification();
  void load();
  window.addEventListener('atendia:payments-changed', reloadPayments);
});
onBeforeUnmount(() => {
  window.removeEventListener('atendia:payments-changed', reloadPayments);
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <section class="flex-1 overflow-auto p-4 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="payments-toolbar">
        <input
          v-model="search"
          class="field"
          type="search"
          placeholder="Buscar por cliente ou pedido"
          aria-label="Buscar pagamentos"
          @input="scheduleSearch"
        />
        <select v-model="state" class="field" aria-label="Filtrar por situação" @change="load()">
          <option v-for="item in filters" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
        <button
          class="btn btn-light"
          type="button"
          :disabled="loading"
          aria-label="Atualizar pagamentos"
          @click="load()"
        >
          <LoaderCircle v-if="loading" :size="17" class="spin" />
          <RefreshCw v-else :size="17" />
        </button>
      </div>

      <p v-if="error" class="field-error mt-4" role="alert">{{ error }}</p>
      <div v-if="loading && !items.length" class="help-text mt-8" role="status">
        <LoaderCircle :size="18" class="spin" />
        Carregando pagamentos…
      </div>
      <div v-else-if="!items.length && !error" class="panel mt-6 p-6 text-center">
        <CreditCard :size="30" class="mx-auto opacity-50" aria-hidden="true" />
        <p class="font-semibold mt-3">Nenhuma cobrança por aqui.</p>
        <p class="help-text mt-1">
          As cobranças aparecem quando a equipe confirma um pedido com a opção de cobrar pelo
          Mercado Pago.
        </p>
        <button class="btn mt-4" type="button" @click="openPaymentSettings">
          <CreditCard :size="16" />
          Configurar pagamento
        </button>
      </div>

      <div v-else class="space-y-3 mt-4">
        <article
          v-for="payment in items"
          :id="`payment-${payment.id}`"
          :key="payment.id"
          class="panel orders-card p-4"
        >
          <div class="flex flex-wrap items-start gap-3 justify-between">
            <div class="min-w-0">
              <h2 class="font-extrabold">
                Pedido #{{ payment.orderNumber || payment.orderId.slice(-6) }}
                <span v-if="payment.contactName" class="font-normal">
                  · {{ payment.contactName }}
                </span>
              </h2>
              <p class="help-text mt-1">
                {{ money(payment.amountCents) }} · criada em {{ date(payment.createdAt) }}
              </p>
            </div>
            <span class="order-fact" :class="stateClass(payment.state)">
              <CheckCircle2 v-if="settled(payment)" :size="13" aria-hidden="true" />
              <Clock3 v-else :size="13" aria-hidden="true" />
              {{ payment.label }}
            </span>
          </div>

          <p v-if="payment.state === 'awaiting' && payment.linkOpen" class="help-text mt-2">
            Link válido até {{ date(payment.linkExpiresAt) }}.
          </p>
          <p v-if="payment.state === 'expired'" class="help-text mt-2">
            O link venceu. Gere outro e envie ao cliente quando quiser.
          </p>
          <p v-if="payment.linkDeliveryStatus === 'failed'" class="field-error mt-2" role="status">
            A mensagem com o link não foi enviada pelo WhatsApp. Use “Reenviar link”.
          </p>
          <p
            v-if="payment.customerConfirmationStatus === 'failed'"
            class="help-text mt-2"
            role="status"
          >
            A confirmação de pagamento não foi enviada ao cliente. Você pode reenviá-la.
          </p>
          <p v-if="payment.manualResolution?.active" class="help-text mt-2">
            Confirmado manualmente. Motivo: {{ payment.manualResolution.reason }}
          </p>

          <div class="flex flex-wrap items-center gap-2 justify-end mt-4">
            <button
              class="btn card-primary"
              type="button"
              :disabled="!!busyId"
              @click="runAction(payment, primaryAction(payment).key)"
            >
              <component :is="primaryAction(payment).icon" :size="16" aria-hidden="true" />
              {{ primaryAction(payment).label }}
            </button>
            <button class="btn btn-light" type="button" @click="setPage('orders')">
              <ArrowUpRight :size="16" aria-hidden="true" />
              Abrir pedido
            </button>
            <button
              class="card-more"
              type="button"
              :disabled="!!busyId"
              :aria-label="`Mais ações do pagamento do pedido #${
                payment.orderNumber || payment.orderId.slice(-6)
              }`"
              aria-haspopup="dialog"
              @click="menuPaymentId = payment.id"
            >
              <MoreHorizontal :size="20" aria-hidden="true" />
            </button>
          </div>

          <div v-if="expanded === payment.id" class="mt-4 border-t pt-3">
            <p class="help-text">
              Pedido: {{ money(payment.orderValueCents) }} · entrega:
              {{ payment.deliveryFeeWaived ? 'isenta' : money(payment.deliveryFeeCents) }} · total:
              {{ money(payment.amountCents) }}
            </p>
            <p class="help-text">Última atualização: {{ date(payment.stateUpdatedAt) }}</p>
            <p v-if="payment.lastSyncedAt" class="help-text">
              Última consulta ao Mercado Pago: {{ date(payment.lastSyncedAt) }}
            </p>
            <ul v-if="payment.attempts.length" class="help-text mt-2">
              <li v-for="attempt in payment.attempts" :key="attempt.providerPaymentId">
                Tentativa {{ attempt.status }}: {{ money(attempt.amountCents) }}
                <template v-if="attempt.reviewReason">— {{ attempt.reviewReason }}</template>
              </li>
            </ul>
            <p v-else class="help-text mt-2">Nenhum pagamento informado pelo Mercado Pago.</p>
            <div v-if="payment.manualAudit.length" class="mt-3">
              <b class="text-sm">Confirmações manuais</b>
              <p v-for="(entry, index) in payment.manualAudit" :key="index" class="help-text">
                {{ entry.action === 'manual-confirm' ? 'Confirmado' : 'Desfeito' }} em
                {{ date(entry.at) }}: {{ entry.reason }}
                {{ entry.providerVerified ? '' : ' (consulta ao provedor inconclusiva)' }}
              </p>
            </div>
          </div>

          <MoreActionsSheet
            :open="menuPaymentId === payment.id"
            :title="`Ações do pagamento #${payment.orderNumber || payment.orderId.slice(-6)}`"
            :items="menuItemsFor(payment)"
            @close="closeMenu"
            @select="onMenuSelect(payment, $event)"
          />
        </article>

        <div v-if="nextCursor !== null" class="flex justify-center pt-2">
          <button
            class="btn btn-light"
            type="button"
            :disabled="loadingMore"
            :aria-busy="loadingMore"
            @click="load(false)"
          >
            <LoaderCircle v-if="loadingMore" :size="16" class="spin" />
            {{ loadingMore ? 'Carregando…' : 'Carregar mais' }}
          </button>
        </div>
      </div>

      <PaymentConfirmDialog
        v-if="dialog"
        :kind="dialog.kind"
        :payment="dialog.payment"
        :busy="!!busyId"
        @close="dialog = null"
        @confirm="confirmDialog"
      />
    </div>
  </section>
</template>

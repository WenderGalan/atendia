<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Truck, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import DeliveryAddressStep from '@/components/delivery/DeliveryAddressStep.vue';
import DeliveryPackageStep from '@/components/delivery/DeliveryPackageStep.vue';
import type { DeliveryQuote } from '@/types/orders';

const emit = defineEmits<{ (event: 'close'): void; (event: 'created'): void }>();
const { settings, quoteStandaloneDelivery, createStandaloneDelivery } = useAppContext();

const step = ref<1 | 2>(1);
const address = ref({
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: settings.value?.storeAddress?.city || '',
  state: settings.value?.storeAddress?.state || 'MS',
  postalCode: '',
  reference: '',
});
const details = ref({
  recipientName: '',
  recipientPhone: '',
  packageDescription: '',
  packageQuantity: 1,
  weightKg: 1,
  dimensions: '',
});
const paymentConfirmed = ref(false);
const quote = ref<DeliveryQuote | null>(null);
const quoting = ref(false);
const creating = ref(false);
const error = ref('');
const fieldErrors = ref<Record<string, string>>({});

watch(
  address,
  () => {
    if (quote.value) quote.value = null;
  },
  { deep: true },
);

function validateAddress() {
  const errors: Record<string, string> = {};
  if (!address.value.street.trim()) errors.street = 'Informe a rua.';
  if (!address.value.number.trim()) errors.number = 'Informe o número.';
  if (!address.value.city.trim()) errors.city = 'Informe a cidade.';
  if (address.value.postalCode.replace(/\D/g, '').length < 8) errors.postalCode = 'Informe o CEP.';
  fieldErrors.value = errors;
  error.value = Object.keys(errors).length ? 'Preencha os campos obrigatórios do endereço.' : '';
  return !Object.keys(errors).length;
}

function validatePackage() {
  const errors: Record<string, string> = {};
  if (!details.value.recipientName.trim()) errors.recipientName = 'Informe o nome do destinatário.';
  if (details.value.recipientPhone.replace(/\D/g, '').length < 10)
    errors.recipientPhone = 'Informe um WhatsApp válido.';
  if (!details.value.packageDescription.trim()) errors.packageDescription = 'Descreva o pacote.';
  if (
    !Number.isFinite(Number(details.value.packageQuantity)) ||
    Number(details.value.packageQuantity) < 1
  )
    errors.packageQuantity = 'Informe pelo menos 1 volume.';
  if (!Number.isFinite(Number(details.value.weightKg)) || Number(details.value.weightKg) <= 0)
    errors.weightKg = 'Informe o peso.';
  else if (Number(details.value.weightKg) > 20) errors.weightKg = 'O limite é 20 kg por volume.';
  fieldErrors.value = errors;
  error.value = Object.keys(errors).length ? 'Preencha os dados do destinatário e do pacote.' : '';
  return !Object.keys(errors).length;
}

function validateAll() {
  const addressOk = validateAddress();
  const packageOk = validatePackage();
  return addressOk && packageOk;
}

function next() {
  if (!validateAddress()) return;
  error.value = '';
  step.value = 2;
}

async function quoteDelivery() {
  if (!validateAll()) return;
  quoting.value = true;
  error.value = '';
  try {
    quote.value = await quoteStandaloneDelivery({ ...address.value });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    quoting.value = false;
  }
}

async function requestDelivery() {
  if (!validateAll()) return;
  if (!quote.value) {
    error.value = 'Calcule a entrega antes de solicitar.';
    return;
  }
  if (!paymentConfirmed.value) {
    error.value = 'Confirme o pagamento antes de solicitar a entrega.';
    return;
  }
  creating.value = true;
  error.value = '';
  try {
    await createStandaloneDelivery({
      address: { ...address.value },
      recipientName: details.value.recipientName.trim(),
      recipientPhone: details.value.recipientPhone.trim(),
      packageDescription: details.value.packageDescription.trim(),
      packageQuantity: details.value.packageQuantity,
      weightKg: details.value.weightKg,
      dimensions: details.value.dimensions.trim(),
    });
    emit('created');
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="draft-modal-backdrop new-delivery-backdrop"
      @click.self="!creating && emit('close')"
      @keydown.esc.stop="!creating && emit('close')"
    >
      <div
        class="panel conversation-state-dialog confirm-dialog new-delivery-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-delivery-title"
      >
        <div class="conversation-state-header">
          <h2 id="new-delivery-title">
            <span class="confirm-dialog-icon" aria-hidden="true">
              <Truck :size="18" />
            </span>
            Nova entrega
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar nova entrega"
            :disabled="creating"
            @click="emit('close')"
          >
            <X :size="20" />
          </button>
        </div>

        <div class="delivery-wizard-steps" aria-label="Etapas da nova entrega">
          <div class="delivery-wizard-step" :class="{ active: step === 1, done: step === 2 }">
            <span>1</span>
            <small>Endereço</small>
          </div>
          <div class="delivery-wizard-line" :class="{ done: step === 2 }" />
          <div class="delivery-wizard-step" :class="{ active: step === 2 }">
            <span>2</span>
            <small>Destinatário e pacote</small>
          </div>
        </div>

        <p v-if="error" class="field-error" role="alert">{{ error }}</p>

        <DeliveryAddressStep v-if="step === 1" v-model:address="address" :errors="fieldErrors" />
        <DeliveryPackageStep
          v-else
          v-model:details="details"
          v-model:payment-confirmed="paymentConfirmed"
          :errors="fieldErrors"
          :quote="quote"
          :disabled="creating"
        />

        <div class="conversation-state-actions order-cancel-actions new-delivery-actions">
          <button
            class="btn btn-light"
            type="button"
            :disabled="creating"
            @click="step === 1 ? emit('close') : (step = 1)"
          >
            <ArrowLeft :size="17" />
            {{ step === 1 ? 'Cancelar' : 'Voltar' }}
          </button>
          <button v-if="step === 1" class="btn" type="button" @click="next">
            Continuar
            <ArrowRight :size="17" />
          </button>
          <template v-else>
            <button
              class="btn btn-soft"
              type="button"
              :disabled="quoting || creating"
              :aria-busy="quoting"
              @click="quoteDelivery"
            >
              <LoaderCircle v-if="quoting" :size="17" class="spin" />
              <Truck v-else :size="17" />
              {{ quoting ? 'Calculando…' : quote ? 'Recalcular entrega' : 'Calcular entrega' }}
            </button>
            <button
              class="btn"
              type="button"
              :disabled="creating"
              :aria-busy="creating"
              @click="requestDelivery"
            >
              <LoaderCircle v-if="creating" :size="17" class="spin" />
              <Check v-else :size="17" />
              {{ creating ? 'Solicitando…' : 'Solicitar entrega' }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Package } from 'lucide-vue-next';
import type { DeliveryQuote } from '@/types/orders';

type Details = {
  recipientName: string;
  recipientPhone: string;
  packageDescription: string;
  packageQuantity: number;
  weightKg: number;
  dimensions: string;
};

const details = defineModel<Details>('details', { required: true });
const paymentConfirmed = defineModel<boolean>('paymentConfirmed', { required: true });
const props = defineProps<{
  errors: Record<string, string>;
  quote: DeliveryQuote | null;
  disabled: boolean;
}>();

const money = computed(() =>
  details.value && props.quote
    ? new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: props.quote.currency || 'BRL',
      }).format(props.quote.feeCents / 100)
    : '',
);

function formatPhoneDigits(digits: string) {
  if (!digits) return '';
  if (digits.length <= 2) return `+55 (${digits}`;
  if (digits.length <= 6) return `+55 (${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10)
    return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function extractLocalDigits(value: string) {
  let digits = value.replace(/\D/g, '');
  if (value.trimStart().startsWith('+55') && digits.startsWith('55')) digits = digits.slice(2);
  else if (!value.trimStart().startsWith('+') && digits.startsWith('55') && digits.length > 11)
    digits = digits.slice(2);
  return digits.slice(0, 11);
}

function localDigitsBefore(value: string, caret: number) {
  let count = value.slice(0, caret).replace(/\D/g, '').length;
  if (value.trimStart().startsWith('+55') && count >= 2) count -= 2;
  return Math.max(0, count);
}

function caretAfterDigits(value: string, count: number) {
  if (!value) return 0;
  const localDigits = value.replace(/\D/g, '').length - 2;
  if (count >= localDigits) return value.length;
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/\d/.test(value[index])) {
      seen += 1;
      // O próximo dígito local começa depois dos separadores (")", espaço, "-").
      if (seen === count + 3) return index;
    }
  }
  return value.length;
}

let lastFormatted = details.value?.recipientPhone || '';
let lastDigits = extractLocalDigits(lastFormatted);

function onPhoneInput(event: Event) {
  const input = event.target as HTMLInputElement;
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  const inputType = (event as InputEvent).inputType || '';
  let digits = extractLocalDigits(raw);
  const previousDigits = lastDigits;

  // Backspace/delete em cima de um caractere de máscara não muda os dígitos:
  // nesse caso remove o dígito vizinho para o campo não ficar travado.
  if (digits === previousDigits && raw.length < lastFormatted.length) {
    const before = localDigitsBefore(raw, caret);
    if (inputType === 'deleteContentForward' || inputType === 'deleteWordForward') {
      if (before < digits.length) digits = digits.slice(0, before) + digits.slice(before + 1);
    } else if (before > 0) {
      digits = digits.slice(0, before - 1) + digits.slice(before);
    }
  }

  digits = digits.slice(0, 11);
  const formatted = formatPhoneDigits(digits);
  const desiredCaret = Math.min(localDigitsBefore(raw, caret), digits.length);
  lastDigits = digits;
  lastFormatted = formatted;
  details.value.recipientPhone = formatted;
  input.value = formatted;
  const position = caretAfterDigits(formatted, desiredCaret);
  input.setSelectionRange(position, position);
}
</script>

<template>
  <div class="new-delivery-section">
    <b>
      <Package :size="16" />
      Destinatário e pacote
    </b>
    <div class="new-delivery-grid">
      <div>
        <label class="label" for="new-delivery-recipient">Nome do destinatário *</label>
        <input
          id="new-delivery-recipient"
          class="field"
          v-model="details.recipientName"
          maxlength="120"
        />
        <p v-if="errors.recipientName" class="field-error">
          {{ errors.recipientName }}
        </p>
      </div>
      <div>
        <label class="label" for="new-delivery-phone">WhatsApp do destinatário *</label>
        <input
          id="new-delivery-phone"
          class="field"
          :value="details.recipientPhone"
          maxlength="19"
          inputmode="tel"
          placeholder="+55 (67) 99999-9999"
          @input="onPhoneInput"
        />
        <p v-if="errors.recipientPhone" class="field-error">
          {{ errors.recipientPhone }}
        </p>
      </div>
      <div class="new-delivery-description">
        <label class="label" for="new-delivery-description">Descrição do pacote *</label>
        <input
          id="new-delivery-description"
          class="field"
          v-model="details.packageDescription"
          maxlength="200"
          placeholder="Ex.: 1 saco de ração 10 kg"
        />
        <p v-if="errors.packageDescription" class="field-error">
          {{ errors.packageDescription }}
        </p>
      </div>
      <div>
        <label class="label" for="new-delivery-quantity">Quantidade *</label>
        <input
          id="new-delivery-quantity"
          class="field"
          type="number"
          min="1"
          max="20"
          v-model.number="details.packageQuantity"
        />
        <p v-if="errors.packageQuantity" class="field-error">
          {{ errors.packageQuantity }}
        </p>
      </div>
      <div>
        <label class="label" for="new-delivery-weight">Peso por volume (kg) *</label>
        <input
          id="new-delivery-weight"
          class="field"
          type="number"
          min="0.1"
          max="20"
          step="0.1"
          v-model.number="details.weightKg"
        />
        <p v-if="errors.weightKg" class="field-error">
          {{ errors.weightKg }}
        </p>
      </div>
      <div class="new-delivery-dimensions">
        <label class="label" for="new-delivery-dimensions">Dimensões (opcional)</label>
        <input
          id="new-delivery-dimensions"
          class="field"
          v-model="details.dimensions"
          maxlength="80"
          placeholder="Ex.: 50 x 35 x 30 cm"
        />
      </div>
    </div>
  </div>

  <div v-if="quote" class="conversation-state-preview new-delivery-quote">
    <span>Cotação Uber Direct</span>
    <p>
      <strong>{{ money }}</strong>
      <span v-if="quote.etaMinutes">· cerca de {{ quote.etaMinutes }} min</span>
    </p>
  </div>

  <label class="order-payment-check">
    <input type="checkbox" v-model="paymentConfirmed" :disabled="disabled" />
    <span>
      <b>Pagamento confirmado</b>
      <small>O atendente confirma o pagamento antes de solicitar a entrega.</small>
    </span>
  </label>
</template>

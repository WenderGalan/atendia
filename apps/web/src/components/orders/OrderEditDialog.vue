<script setup lang="ts">
import { reactive, ref } from 'vue';
import { LoaderCircle, Plus, Save, Trash2, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import type { Order, OrderInput } from '@/types/orders';

const props = defineProps<{ order: Order; loading: boolean }>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'save', input: OrderInput): void;
}>();

const { formatWhatsappPhone } = useAppContext();

const form = reactive<OrderInput>({
  items: props.order.items.length
    ? props.order.items.map((item) => ({ ...item }))
    : [{ description: '', quantity: '', notes: '' }],
  fulfillment: props.order.fulfillment,
  address: { ...props.order.address },
  scheduleText: props.order.scheduleText,
  notes: props.order.notes,
});
const formError = ref('');

function addItem() {
  if (form.items.length < 30) form.items.push({ description: '', quantity: '', notes: '' });
}

function removeItem(index: number) {
  if (form.items.length > 1) form.items.splice(index, 1);
}

function validate() {
  if (!form.items.some((item) => item.description.trim())) return 'Informe ao menos um item.';
  if (!form.scheduleText.trim()) return 'Informe quando o cliente quer receber ou retirar.';
  if (form.fulfillment === 'DELIVERY') {
    const required = [form.address.street, form.address.number, form.address.city];
    if (required.some((value) => !String(value || '').trim()))
      return 'Informe rua, número e cidade para a entrega.';
  }
  return '';
}

function submit() {
  formError.value = validate();
  if (formError.value) return;
  emit('save', {
    items: form.items.map((item) => ({
      description: item.description.trim(),
      quantity: item.quantity.trim(),
      notes: item.notes.trim(),
    })),
    fulfillment: form.fulfillment,
    address: { ...form.address },
    scheduleText: form.scheduleText.trim(),
    notes: form.notes.trim(),
  });
}

function close() {
  if (!props.loading) emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div class="draft-modal-backdrop" @click.self="close" @keydown.esc.stop="close">
      <div
        class="panel draft-modal order-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-edit-title"
      >
        <div class="flex justify-between items-start gap-3">
          <div>
            <h2 id="order-edit-title" class="font-extrabold text-xl">Editar pedido</h2>
            <p class="text-sm text-slate-500 mt-1">
              {{ formatWhatsappPhone(order.chatId) }} · revise os dados antes de confirmar.
            </p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar edição"
            :disabled="loading"
            @click="close"
          >
            <X :size="20" />
          </button>
        </div>

        <form class="space-y-5 mt-5" @submit.prevent="submit">
          <fieldset class="order-edit-section">
            <legend>Itens</legend>
            <div v-for="(item, index) in form.items" :key="index" class="order-edit-item">
              <input
                class="field"
                v-model="item.description"
                maxlength="200"
                placeholder="Item"
                :aria-label="`Descrição do item ${index + 1}`"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="item.quantity"
                maxlength="40"
                placeholder="Qtd."
                :aria-label="`Quantidade do item ${index + 1}`"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="item.notes"
                maxlength="200"
                placeholder="Observação"
                :aria-label="`Observação do item ${index + 1}`"
                :disabled="loading"
              />
              <button
                class="icon-button order-edit-remove"
                type="button"
                :aria-label="`Remover item ${index + 1}`"
                :disabled="loading || form.items.length === 1"
                @click="removeItem(index)"
              >
                <Trash2 :size="17" />
              </button>
            </div>
            <button
              class="text-action"
              type="button"
              :disabled="loading || form.items.length >= 30"
              @click="addItem"
            >
              <Plus :size="15" />
              Adicionar item
            </button>
          </fieldset>

          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label class="label" for="order-fulfillment">Modalidade</label>
              <select
                id="order-fulfillment"
                class="field"
                v-model="form.fulfillment"
                :disabled="loading"
              >
                <option value="DELIVERY">Entrega</option>
                <option value="PICKUP">Retirada na loja</option>
              </select>
            </div>
            <div>
              <label class="label" for="order-schedule">Quando</label>
              <input
                id="order-schedule"
                class="field"
                v-model="form.scheduleText"
                maxlength="300"
                placeholder="Ex.: amanhã às 18h, o quanto antes"
                :disabled="loading"
              />
            </div>
          </div>

          <fieldset v-if="form.fulfillment === 'DELIVERY'" class="order-edit-section">
            <legend>Endereço de entrega</legend>
            <div class="order-edit-address">
              <input
                class="field order-edit-street"
                v-model="form.address.street"
                maxlength="200"
                placeholder="Rua"
                aria-label="Rua"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.number"
                maxlength="40"
                placeholder="Número"
                aria-label="Número"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.complement"
                maxlength="120"
                placeholder="Complemento"
                aria-label="Complemento"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.neighborhood"
                maxlength="120"
                placeholder="Bairro"
                aria-label="Bairro"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.city"
                maxlength="120"
                placeholder="Cidade"
                aria-label="Cidade"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.state"
                maxlength="60"
                placeholder="UF"
                aria-label="Estado"
                :disabled="loading"
              />
              <input
                class="field"
                v-model="form.address.postalCode"
                maxlength="20"
                placeholder="CEP"
                aria-label="CEP"
                :disabled="loading"
              />
              <input
                class="field order-edit-reference"
                v-model="form.address.reference"
                maxlength="200"
                placeholder="Ponto de referência"
                aria-label="Ponto de referência"
                :disabled="loading"
              />
            </div>
          </fieldset>

          <div>
            <label class="label" for="order-notes">Observações</label>
            <textarea
              id="order-notes"
              class="field"
              rows="2"
              v-model="form.notes"
              maxlength="1000"
              :disabled="loading"
            ></textarea>
          </div>

          <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>

          <div class="conversation-state-actions">
            <button class="btn btn-light" type="button" :disabled="loading" @click="close">
              <X :size="17" />
              Voltar
            </button>
            <button class="btn" type="submit" :disabled="loading" :aria-busy="loading">
              <LoaderCircle v-if="loading" :size="17" class="spin" />
              <Save v-else :size="17" />
              {{ loading ? 'Salvando…' : 'Salvar alterações' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

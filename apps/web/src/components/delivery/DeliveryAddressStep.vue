<script setup lang="ts">
import { MapPin } from 'lucide-vue-next';
import AddressAutocomplete from '@/components/common/AddressAutocomplete.vue';

type Address = {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  reference: string;
};

const address = defineModel<Address>('address', { required: true });
defineProps<{ errors: Record<string, string> }>();

function fillAddress(value: {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
}) {
  address.value.street = value.street;
  address.value.number = value.number;
  address.value.neighborhood = value.neighborhood;
  address.value.city = value.city;
  address.value.state = value.state;
  address.value.postalCode = value.postalCode;
}
</script>

<template>
  <div class="new-delivery-section">
    <b>
      <MapPin :size="16" />
      Endereço de entrega
    </b>
    <p class="help-text">Informe o CEP; a UF padrão é MS e pode ser alterada se necessário.</p>
    <AddressAutocomplete @select="fillAddress" />
    <div class="delivery-address-grid">
      <div class="delivery-address-street">
        <label class="label" for="new-delivery-street">Rua *</label>
        <input id="new-delivery-street" class="field" v-model="address.street" maxlength="200" />
        <p v-if="errors.street" class="field-error">{{ errors.street }}</p>
      </div>
      <div class="delivery-address-number">
        <label class="label" for="new-delivery-number">Número *</label>
        <input id="new-delivery-number" class="field" v-model="address.number" maxlength="40" />
        <p v-if="errors.number" class="field-error">{{ errors.number }}</p>
      </div>
      <div class="delivery-address-complement">
        <label class="label" for="new-delivery-complement">Complemento</label>
        <input
          id="new-delivery-complement"
          class="field"
          v-model="address.complement"
          maxlength="120"
        />
      </div>
      <div class="delivery-address-neighborhood">
        <label class="label" for="new-delivery-neighborhood">Bairro</label>
        <input
          id="new-delivery-neighborhood"
          class="field"
          v-model="address.neighborhood"
          maxlength="120"
        />
      </div>
      <div class="delivery-address-city">
        <label class="label" for="new-delivery-city">Cidade *</label>
        <input id="new-delivery-city" class="field" v-model="address.city" maxlength="120" />
        <p v-if="errors.city" class="field-error">{{ errors.city }}</p>
      </div>
      <div class="delivery-address-state">
        <label class="label" for="new-delivery-state">UF</label>
        <input id="new-delivery-state" class="field" v-model="address.state" maxlength="60" />
        <p v-if="errors.state" class="field-error">{{ errors.state }}</p>
      </div>
      <div class="delivery-address-postal">
        <label class="label" for="new-delivery-postal">CEP *</label>
        <input id="new-delivery-postal" class="field" v-model="address.postalCode" maxlength="20" />
        <p v-if="errors.postalCode" class="field-error">{{ errors.postalCode }}</p>
      </div>
      <div class="delivery-address-reference">
        <label class="label" for="new-delivery-reference">Referência</label>
        <input
          id="new-delivery-reference"
          class="field"
          v-model="address.reference"
          maxlength="200"
        />
      </div>
    </div>
  </div>
</template>

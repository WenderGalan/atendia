<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { LoaderCircle, MapPin, Search } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

type Suggestion = {
  label: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
};

const emit = defineEmits<{ (event: 'select', value: Suggestion): void }>();
const { searchAddresses } = useAppContext();

const query = ref('');
const items = ref<Suggestion[]>([]);
const loading = ref(false);
const error = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;
let requestId = 0;

function onInput() {
  clearTimeout(timer);
  const value = query.value.trim();
  error.value = '';
  if (value.length < 3) {
    items.value = [];
    loading.value = false;
    return;
  }
  timer = setTimeout(async () => {
    const id = ++requestId;
    loading.value = true;
    try {
      const data = await searchAddresses(value);
      if (id === requestId) items.value = data;
    } catch (e) {
      if (id === requestId) error.value = (e as Error).message;
    } finally {
      if (id === requestId) loading.value = false;
    }
  }, 400);
}

function choose(item: Suggestion) {
  const typedNumber = query.value.match(/\b(\d{1,6})\b/)?.[1] || '';
  emit('select', { ...item, number: item.number || typedNumber });
  query.value = item.label;
  items.value = [];
}

onUnmounted(() => clearTimeout(timer));
</script>

<template>
  <div class="address-autocomplete">
    <label class="label" for="address-search">Buscar endereço no mapa</label>
    <div class="address-search-field">
      <Search :size="16" aria-hidden="true" />
      <input
        id="address-search"
        class="field with-icon"
        v-model="query"
        type="search"
        autocomplete="off"
        placeholder="Digite rua, número e bairro"
        @input="onInput"
      />
      <LoaderCircle
        v-if="loading"
        :size="16"
        class="spin address-search-loading"
        aria-label="Buscando endereços"
      />
    </div>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <ul
      v-if="items.length"
      class="address-suggestions"
      role="listbox"
      aria-label="Endereços encontrados"
    >
      <li v-for="item in items" :key="item.label" role="option" :aria-selected="false">
        <button type="button" @click="choose(item)">
          <MapPin :size="15" aria-hidden="true" />
          <span>
            <b>{{ item.street }}{{ item.number ? `, ${item.number}` : '' }}</b>
            <small>{{ item.neighborhood }} · {{ item.city }}/{{ item.state }}</small>
          </span>
        </button>
      </li>
    </ul>
    <p v-else-if="query.trim().length >= 3 && !loading && !error" class="help-text">
      Nenhum endereço encontrado. Você pode preencher os campos manualmente.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { Plus, Tags, X } from 'lucide-vue-next';

type Entry = { kind: 'option' | 'create'; value: string };

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    options: string[];
    inputId?: string;
    disabled?: boolean;
    max?: number;
  }>(),
  { inputId: undefined, disabled: false, max: 8 },
);

const emit = defineEmits<{
  'update:modelValue': [value: string[]];
  create: [name: string];
}>();

const generatedId = useId();
const query = ref('');
const open = ref(false);
const activeIndex = ref(-1);
const inputRef = ref<HTMLInputElement | null>(null);

const normalize = (value: string) =>
  value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');

const fieldId = computed(() => props.inputId || `category-picker-${generatedId}`);
const listId = computed(() => `${fieldId.value}-listbox`);
const selected = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []));
const selectedKeys = computed(() => new Set(selected.value.map(normalize)));
const atLimit = computed(() => selected.value.length >= props.max);
const trimmedQuery = computed(() => query.value.trim().replace(/\s+/g, ' '));
const filteredOptions = computed(() => {
  const term = normalize(query.value);
  return props.options.filter(
    (name) => !selectedKeys.value.has(normalize(name)) && (!term || normalize(name).includes(term)),
  );
});
const canCreate = computed(() => {
  if (!trimmedQuery.value || props.disabled || atLimit.value) return false;
  const key = normalize(trimmedQuery.value);
  return !props.options.some((name) => normalize(name) === key) && !selectedKeys.value.has(key);
});
const entries = computed<Entry[]>(() => [
  ...(canCreate.value ? [{ kind: 'create' as const, value: trimmedQuery.value }] : []),
  ...filteredOptions.value.map((name) => ({ kind: 'option' as const, value: name })),
]);
const placeholder = computed(() =>
  atLimit.value
    ? `Limite de ${props.max} categorias atingido`
    : 'Digite para buscar ou criar uma categoria',
);

watch(
  () => [query.value, entries.value.length],
  () => {
    activeIndex.value = entries.value.length ? 0 : -1;
  },
);

watch(atLimit, (value) => {
  if (value) open.value = false;
});

function focusInput() {
  if (!props.disabled) inputRef.value?.focus();
}

function select(name: string) {
  if (props.disabled || selectedKeys.value.has(normalize(name)) || atLimit.value) return;
  emit('update:modelValue', [...selected.value, name]);
  query.value = '';
  open.value = selected.value.length + 1 < props.max;
  void nextTick(focusInput);
}

function remove(name: string) {
  if (props.disabled) return;
  emit(
    'update:modelValue',
    selected.value.filter((item) => normalize(item) !== normalize(name)),
  );
  void nextTick(focusInput);
}

function requestCreate() {
  if (!canCreate.value) return;
  const name = trimmedQuery.value;
  emit('create', name);
  query.value = '';
  open.value = true;
  void nextTick(focusInput);
}

function commit() {
  const entry = entries.value[activeIndex.value] ?? entries.value[0];
  if (entry) {
    if (entry.kind === 'create') requestCreate();
    else select(entry.value);
    return;
  }
  const existing = props.options.find((name) => normalize(name) === normalize(trimmedQuery.value));
  if (existing && !selectedKeys.value.has(normalize(existing))) select(existing);
  else requestCreate();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    open.value = true;
    activeIndex.value = Math.min(activeIndex.value + 1, entries.value.length - 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    activeIndex.value = Math.max(activeIndex.value - 1, 0);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    commit();
  } else if (event.key === 'Escape') {
    open.value = false;
    activeIndex.value = -1;
  } else if (event.key === 'Backspace' && !query.value && selected.value.length) {
    remove(selected.value[selected.value.length - 1]);
  }
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (next && (event.currentTarget as HTMLElement).contains(next)) return;
  open.value = false;
  activeIndex.value = -1;
}
</script>

<template>
  <div class="category-picker" @focusout="onFocusOut">
    <div class="category-picker-field" :class="{ 'is-disabled': disabled }" @click="focusInput">
      <span v-for="name in selected" :key="name" class="category-chip">
        {{ name }}
        <button
          type="button"
          class="category-chip-remove"
          :disabled="disabled"
          :aria-label="`Remover categoria ${name}`"
          @click.stop="remove(name)"
        >
          <X :size="13" aria-hidden="true" />
        </button>
      </span>
      <input
        :id="fieldId"
        ref="inputRef"
        v-model="query"
        class="category-picker-input"
        type="text"
        role="combobox"
        autocomplete="off"
        :aria-expanded="open"
        :aria-controls="listId"
        :aria-activedescendant="
          open && activeIndex >= 0 ? `${fieldId}-option-${activeIndex}` : undefined
        "
        :aria-autocomplete="'list'"
        :placeholder="placeholder"
        :disabled="disabled || atLimit"
        @focus="open = true"
        @keydown="onKeydown"
      />
    </div>
    <div
      v-if="open"
      :id="listId"
      class="category-picker-menu"
      role="listbox"
      aria-label="Categorias"
    >
      <button
        v-for="(entry, index) in entries"
        :id="`${fieldId}-option-${index}`"
        :key="`${entry.kind}:${entry.value}`"
        type="button"
        role="option"
        class="category-picker-option"
        :class="{
          active: index === activeIndex,
          'category-picker-option--create': entry.kind === 'create',
        }"
        :aria-selected="index === activeIndex"
        @mousedown.prevent
        @mousemove="activeIndex = index"
        @click="entry.kind === 'create' ? requestCreate() : select(entry.value)"
      >
        <Plus v-if="entry.kind === 'create'" :size="15" aria-hidden="true" />
        <Tags v-else :size="15" aria-hidden="true" />
        <span>
          {{ entry.kind === 'create' ? `Criar categoria “${entry.value}”` : entry.value }}
        </span>
      </button>
      <p v-if="!entries.length" class="category-picker-empty">
        Nenhuma categoria disponível para essa busca.
      </p>
    </div>
  </div>
</template>

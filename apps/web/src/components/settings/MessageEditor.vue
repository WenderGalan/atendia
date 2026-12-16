<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronDown, Eye, EyeOff, GripVertical, Plus } from 'lucide-vue-next';
import type { MessageVariable } from '@/types/ui';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    id?: string;
    label?: string;
    hint?: string;
    variables?: MessageVariable[];
    rows?: number;
    maxlength?: number;
    disabled?: boolean;
    placeholder?: string;
  }>(),
  {
    rows: 3,
    maxlength: 1000,
    variables: () => [],
    disabled: false,
    placeholder: '',
  },
);

const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const field = ref<HTMLTextAreaElement | null>(null);
const variablesRoot = ref<HTMLElement | null>(null);
const variablesButton = ref<HTMLButtonElement | null>(null);
const variablesOpen = ref(false);
const dragging = ref(false);
const simulating = ref(false);
const savedSelection = ref<{ start: number; end: number } | null>(null);
const canSimulate = computed(
  () => props.variables.length > 0 && !!String(props.modelValue || '').trim(),
);
const variablesMenuId = computed(() => (props.id ? `${props.id}-variables` : undefined));
const simulatedText = computed(() => {
  const samples = new Map(
    props.variables.map((variable) => [variable.token.toLowerCase(), variable.sample]),
  );
  return String(props.modelValue || '').replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (match, token: string) => samples.get(token.toLowerCase()) ?? match,
  );
});

function toggleSimulation() {
  if (!simulating.value && !canSimulate.value) return;
  simulating.value = !simulating.value;
  if (simulating.value) {
    dragging.value = false;
    variablesOpen.value = false;
  }
}

function toggleVariables() {
  if (props.disabled || simulating.value) return;
  variablesOpen.value = !variablesOpen.value;
}

function closeVariables() {
  variablesOpen.value = false;
}

function chooseVariable(token: string) {
  insertAt(token);
  variablesOpen.value = false;
}

function onDocumentPointerDown(event: Event) {
  if (dragging.value || !variablesOpen.value || variablesRoot.value?.contains(event.target as Node))
    return;
  variablesOpen.value = false;
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !variablesOpen.value) return;
  variablesOpen.value = false;
  variablesButton.value?.focus();
}

function onVariablesFocusOut(event: FocusEvent) {
  if (dragging.value) return;
  if (!variablesRoot.value?.contains(event.relatedTarget as Node)) variablesOpen.value = false;
}

function rememberSelection() {
  const element = field.value;
  if (!element) return;
  savedSelection.value = { start: element.selectionStart, end: element.selectionEnd };
}

function insertAt(token: string, offset?: number | null) {
  if (props.disabled || simulating.value) return;
  const element = field.value;
  const value = String(props.modelValue || '');
  const focused = !!element && document.activeElement === element;
  const selection =
    offset !== undefined && offset !== null
      ? { start: offset, end: offset }
      : focused
        ? {
            start: element?.selectionStart ?? value.length,
            end: element?.selectionEnd ?? value.length,
          }
        : (savedSelection.value ?? { start: value.length, end: value.length });
  const start = selection.start;
  const end = selection.end;
  const snippet = `{{ ${token} }}`;
  const nextValue = value.slice(0, start) + snippet + value.slice(end);
  emit('update:modelValue', nextValue);
  void nextTick(() => {
    element?.focus();
    const cursor = start + snippet.length;
    element?.setSelectionRange(cursor, cursor);
    savedSelection.value = { start: cursor, end: cursor };
  });
}

function startDrag(event: DragEvent, token: string) {
  if (props.disabled || simulating.value) {
    event.preventDefault();
    return;
  }
  dragging.value = true;
  event.dataTransfer?.setData('application/x-atendia-variable', token);
  event.dataTransfer?.setData('text/plain', token);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
}

function endDrag() {
  dragging.value = false;
  variablesOpen.value = false;
}

function caretOffsetAt(event: DragEvent) {
  const element = field.value;
  if (!element) return null;
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const position = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
  if (position?.offsetNode === element) return position.offset;
  const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
  if (range?.startContainer === element) return range.startOffset;
  return null;
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  variablesOpen.value = false;
  if (props.disabled || simulating.value) return;
  const token = event.dataTransfer?.getData('application/x-atendia-variable');
  if (!token) return;
  insertAt(token, caretOffsetAt(event));
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value);
}

watch(
  () => [props.disabled, simulating.value],
  () => {
    if (props.disabled || simulating.value) variablesOpen.value = false;
  },
);

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onDocumentKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onDocumentKeydown);
});
</script>

<template>
  <div class="message-editor" :class="{ dragging, simulating }">
    <div v-if="label || variables.length" class="message-editor-head">
      <label v-if="label" class="label" :for="id">{{ label }}</label>
      <div v-if="variables.length" class="message-editor-actions">
        <div ref="variablesRoot" class="message-editor-variables" @focusout="onVariablesFocusOut">
          <button
            ref="variablesButton"
            class="btn btn-soft btn-sm message-editor-variables-trigger"
            type="button"
            aria-haspopup="menu"
            :aria-expanded="variablesOpen"
            :aria-controls="variablesMenuId"
            :disabled="disabled || simulating"
            @click="toggleVariables"
          >
            <Plus :size="15" aria-hidden="true" />
            Variáveis
            <ChevronDown :size="14" class="message-editor-variables-chevron" aria-hidden="true" />
          </button>
          <div
            v-if="variablesOpen"
            :id="variablesMenuId"
            class="message-editor-variables-menu"
            role="menu"
            aria-label="Variáveis disponíveis"
          >
            <button
              v-for="variable in variables"
              :key="variable.token"
              class="message-variable-option"
              type="button"
              role="menuitem"
              draggable="true"
              :disabled="disabled || simulating"
              :title="`Arraste para o texto ou clique para inserir ${variable.label}`"
              @click="chooseVariable(variable.token)"
              @dragstart="startDrag($event, variable.token)"
              @dragend="endDrag"
            >
              <GripVertical :size="14" aria-hidden="true" />
              <span>{{ variable.label }}</span>
            </button>
          </div>
        </div>
        <button
          class="btn btn-soft btn-sm message-editor-simulate"
          type="button"
          :aria-pressed="simulating"
          :aria-controls="id ? `${id}-preview` : undefined"
          :disabled="!simulating && !canSimulate"
          :title="
            simulating
              ? 'Voltar a editar a mensagem'
              : canSimulate
                ? 'Mostrar a mensagem com valores de exemplo'
                : 'Escreva a mensagem antes de simular'
          "
          @click="toggleSimulation"
        >
          <EyeOff v-if="simulating" :size="15" aria-hidden="true" />
          <Eye v-else :size="15" aria-hidden="true" />
          {{ simulating ? 'Fechar simulação' : 'Simular' }}
        </button>
      </div>
    </div>
    <textarea
      :id="id"
      ref="field"
      class="field"
      :rows="rows"
      :maxlength="maxlength"
      :disabled="disabled || simulating"
      :placeholder="placeholder"
      :value="modelValue"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      @input="onInput"
      @select="rememberSelection"
      @click="rememberSelection"
      @keyup="rememberSelection"
      @blur="rememberSelection"
      @dragover.prevent
      @drop.prevent="onDrop"
    ></textarea>
    <div
      v-if="simulating"
      :id="id ? `${id}-preview` : undefined"
      class="message-editor-preview"
      role="status"
      aria-live="polite"
    >
      <span>Pré-visualização com valores de exemplo</span>
      <p>{{ simulatedText || 'A mensagem está vazia.' }}</p>
    </div>
    <p v-if="hint" :id="`${id}-hint`" class="help-text message-editor-hint">{{ hint }}</p>
  </div>
</template>

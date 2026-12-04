<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { Braces } from 'lucide-vue-next';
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
const dragging = ref(false);
const savedSelection = ref<{ start: number; end: number } | null>(null);

function rememberSelection() {
  const element = field.value;
  if (!element) return;
  savedSelection.value = { start: element.selectionStart, end: element.selectionEnd };
}

function insertAt(token: string, offset?: number | null) {
  if (props.disabled) return;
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
  if (props.disabled) {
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
  if (props.disabled) return;
  const token = event.dataTransfer?.getData('application/x-atendia-variable');
  if (!token) return;
  insertAt(token, caretOffsetAt(event));
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value);
}
</script>

<template>
  <div class="message-editor" :class="{ dragging }">
    <label v-if="label" class="label" :for="id">{{ label }}</label>
    <div v-if="variables.length" class="message-editor-vars">
      <span>Variáveis</span>
      <button
        v-for="variable in variables"
        :key="variable.token"
        class="variable-chip"
        type="button"
        draggable="true"
        :disabled="disabled"
        :aria-label="`Inserir variável ${variable.label}`"
        :title="`Arraste para o texto ou clique para inserir ${variable.label}`"
        @click="insertAt(variable.token)"
        @dragstart="startDrag($event, variable.token)"
        @dragend="endDrag"
      >
        <Braces :size="13" aria-hidden="true" />
        {{ variable.label }}
      </button>
    </div>
    <textarea
      :id="id"
      ref="field"
      class="field"
      :rows="rows"
      :maxlength="maxlength"
      :disabled="disabled"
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
    <p v-if="hint" :id="`${id}-hint`" class="help-text message-editor-hint">{{ hint }}</p>
  </div>
</template>

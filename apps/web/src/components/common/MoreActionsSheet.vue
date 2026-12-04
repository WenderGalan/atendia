<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronRight, X } from 'lucide-vue-next';
import type { ActionSheetItem } from '@/types/ui';

const props = defineProps<{
  open: boolean;
  title: string;
  items: ActionSheetItem[];
}>();
const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'select', key: string): void;
}>();

const sheet = ref<HTMLElement | null>(null);
let previousFocus: HTMLElement | null = null;

function close() {
  emit('close');
}

function choose(item: ActionSheetItem) {
  if (item.disabled) return;
  emit('select', item.key);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation();
    close();
    return;
  }
  if (event.key !== 'Tab' || !sheet.value) return;
  const nodes = Array.from(
    sheet.value.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
  );
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

watch(
  () => props.open,
  async (open) => {
    document.body.classList.toggle('sheet-open', open);
    if (open) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      await nextTick();
      sheet.value?.querySelector<HTMLButtonElement>('.action-sheet-item:not(:disabled)')?.focus();
    } else {
      previousFocus?.focus?.();
      previousFocus = null;
    }
  },
);

onBeforeUnmount(() => {
  document.body.classList.remove('sheet-open');
  previousFocus?.focus?.();
  previousFocus = null;
});
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open" class="action-sheet-backdrop" @click.self="close" @keydown="onKeydown">
        <div
          ref="sheet"
          class="action-sheet"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
        >
          <header class="action-sheet-header">
            <h2>{{ title }}</h2>
            <button class="icon-button" type="button" aria-label="Fechar ações" @click="close">
              <X :size="20" />
            </button>
          </header>
          <div class="action-sheet-list" role="menu">
            <button
              v-for="item in items"
              :key="item.key"
              class="action-sheet-item"
              :class="{ danger: item.danger }"
              type="button"
              role="menuitem"
              :disabled="item.disabled"
              @click="choose(item)"
            >
              <component :is="item.icon" v-if="item.icon" :size="18" aria-hidden="true" />
              <span>
                <b>{{ item.label }}</b>
                <small v-if="item.hint">{{ item.hint }}</small>
              </span>
              <ChevronRight :size="17" aria-hidden="true" />
            </button>
          </div>
          <button class="btn btn-light action-sheet-cancel" type="button" @click="close">
            <X :size="17" />
            Cancelar
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

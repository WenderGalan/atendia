<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { Check, Trash2, TriangleAlert, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

const { confirmDialog, answerConfirm } = useAppContext();

const cancelButton = ref<HTMLButtonElement | null>(null);
let lastFocused: HTMLElement | null = null;

watch(
  () => confirmDialog.value,
  async (dialog) => {
    if (dialog) {
      lastFocused = document.activeElement as HTMLElement | null;
      await nextTick();
      cancelButton.value?.focus();
    } else if (lastFocused?.isConnected) {
      lastFocused.focus();
      lastFocused = null;
    }
  },
);
</script>

<template>
  <Teleport to="body">
    <div v-if="confirmDialog" class="draft-modal-backdrop" @click.self="answerConfirm(false)">
      <div
        class="panel conversation-state-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        @keydown.esc.stop="answerConfirm(false)"
      >
        <div class="conversation-state-header">
          <h2 id="confirm-dialog-title">
            <span
              class="confirm-dialog-icon"
              :class="{ danger: confirmDialog.danger }"
              aria-hidden="true"
            >
              <TriangleAlert :size="18" />
            </span>
            {{ confirmDialog.title }}
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar confirmação"
            @click="answerConfirm(false)"
          >
            <X :size="20" />
          </button>
        </div>
        <p id="confirm-dialog-message" class="conversation-state-text">
          {{ confirmDialog.message }}
        </p>
        <div class="conversation-state-actions">
          <button
            ref="cancelButton"
            class="btn btn-light"
            type="button"
            @click="answerConfirm(false)"
          >
            <X :size="17" />
            {{ confirmDialog.cancelLabel }}
          </button>
          <button
            class="btn"
            :class="{ 'btn-danger': confirmDialog.danger }"
            type="button"
            @click="answerConfirm(true)"
          >
            <Trash2 v-if="confirmDialog.danger" :size="17" />
            <Check v-else :size="17" />
            {{ confirmDialog.confirmLabel }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

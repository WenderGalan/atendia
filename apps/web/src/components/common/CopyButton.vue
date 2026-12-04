<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { Check, Copy } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { copyText } from '@/utils/clipboard';

const props = withDefaults(
  defineProps<{
    value: unknown;
    label?: string;
    toast?: string;
    compact?: boolean;
    size?: number;
  }>(),
  {
    label: 'Copiar',
    toast: 'Copiado.',
    compact: false,
    size: 15,
  },
);

const { showToast } = useAppContext();
const copied = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy() {
  const ok = await copyText(props.value);
  showToast(
    ok ? 'success' : 'error',
    ok ? props.toast : 'Não foi possível copiar. Tente novamente ou selecione o texto.',
  );
  if (!ok) return;
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => (copied.value = false), 1600);
}

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <button
    class="copy-button"
    :class="{ compact, copied }"
    type="button"
    :aria-label="label"
    :title="label"
    @click.stop="copy"
  >
    <Check v-if="copied" :size="size" aria-hidden="true" />
    <Copy v-else :size="size" aria-hidden="true" />
  </button>
</template>

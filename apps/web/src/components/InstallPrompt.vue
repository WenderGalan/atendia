<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { Download, X, LoaderCircle } from 'lucide-vue-next';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
const dismissedKey = 'atendia-install-dismissed';
const visible = ref(false),
  installEvent = ref<InstallEvent | null>(null),
  isIos = ref(false),
  installing = ref(false);
let canSuggest = false;
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
function onBeforeInstall(event: Event) {
  if (!canSuggest || standalone()) return;
  event.preventDefault();
  installEvent.value = event as InstallEvent;
  visible.value = true;
}
function onInstalled() {
  visible.value = false;
  installEvent.value = null;
}
function dismiss() {
  visible.value = false;
  canSuggest = false;
  try {
    localStorage.setItem(dismissedKey, '1');
  } catch {}
}
async function install() {
  const event = installEvent.value;
  if (!event || installing.value) return;
  installing.value = true;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') visible.value = false;
  } catch {
    visible.value = true;
  } finally {
    installing.value = false;
    installEvent.value = null;
  }
}
onMounted(() => {
  const mobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && window.matchMedia('(max-width: 700px)').matches);
  isIos.value = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(dismissedKey) === '1';
  } catch {}
  canSuggest = mobile && !dismissed;
  visible.value = canSuggest && !standalone();
  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onInstalled);
});
onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  window.removeEventListener('appinstalled', onInstalled);
});
</script>

<template>
  <aside v-if="visible" class="install-prompt" aria-label="Adicionar AtendIA à tela inicial">
    <div class="install-prompt-icon"><Download :size="20" aria-hidden="true" /></div>
    <div class="install-prompt-copy">
      <strong>AtendIA na sua tela inicial</strong>
      <p v-if="installEvent">Abra o painel direto pelo ícone no celular.</p>
      <p v-else-if="isIos">
        Toque em Compartilhar no navegador e escolha “Adicionar à Tela de Início”.
      </p>
      <p v-else>Abra o menu do navegador e escolha “Adicionar à tela inicial”.</p>
    </div>
    <button
      v-if="installEvent"
      class="install-prompt-action"
      type="button"
      :disabled="installing"
      :aria-busy="installing"
      @click="install"
    >
      <LoaderCircle v-if="installing" :size="15" class="spin" />
      {{ installing ? 'Abrindo…' : 'Adicionar' }}
    </button>
    <button
      class="install-prompt-close"
      type="button"
      aria-label="Fechar sugestão de instalação"
      @click="dismiss"
    >
      <X :size="18" />
    </button>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Bell, BellOff, CheckCircle2, Hand, LoaderCircle, X } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const { stateDialog, settings, busy, closeStateDialog, confirmStateChange } = useAppContext();

const kind = computed(() => stateDialog.value?.action || 'takeover');
const title = computed(() =>
  kind.value === 'takeover' ? 'Assumir atendimento' : 'Encerrar atendimento',
);
const notifyLabel = computed(() =>
  kind.value === 'takeover' ? 'Notificar e assumir' : 'Notificar e encerrar',
);
const message = computed(() =>
  String(
    kind.value === 'takeover' ? settings.value?.assumeMessage : settings.value?.closeMessage,
  ).trim(),
);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="stateDialog"
      class="draft-modal-backdrop"
      @click.self="closeStateDialog"
      @keydown.esc.stop="closeStateDialog"
    >
      <div
        class="panel conversation-state-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conversation-state-title"
      >
        <div class="conversation-state-header">
          <h2 id="conversation-state-title">
            <Hand v-if="kind === 'takeover'" :size="20" aria-hidden="true" />
            <CheckCircle2 v-else :size="20" aria-hidden="true" />
            {{ title }}
          </h2>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar"
            :disabled="busy"
            @click="closeStateDialog"
          >
            <X :size="20" />
          </button>
        </div>
        <p class="conversation-state-text">
          Deseja avisar
          <strong>{{ stateDialog.name }}</strong>
          pelo WhatsApp? Se escolher não notificar, o atendimento será alterado sem enviar mensagem
          ao cliente.
        </p>
        <div v-if="message" class="conversation-state-preview">
          <span>Mensagem padrão</span>
          <p>{{ message }}</p>
        </div>
        <div class="conversation-state-actions">
          <button
            class="btn btn-light"
            type="button"
            :disabled="busy"
            @click="confirmStateChange(false)"
          >
            <BellOff :size="17" />
            Não notificar
          </button>
          <button
            class="btn"
            type="button"
            :disabled="busy"
            :aria-busy="busy"
            @click="confirmStateChange(true)"
          >
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Bell v-else :size="17" />
            {{ busy ? 'Processando…' : notifyLabel }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

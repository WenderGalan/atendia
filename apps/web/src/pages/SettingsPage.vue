<script setup lang="ts">
import { Check, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import WhatsappPanel from '@/components/settings/WhatsappPanel.vue';
import AutomationPanel from '@/components/settings/AutomationPanel.vue';
import AiSettingsPanel from '@/components/settings/AiSettingsPanel.vue';
import HumanSettingsPanel from '@/components/settings/HumanSettingsPanel.vue';
import AppearancePanel from '@/components/settings/AppearancePanel.vue';
const { busy, settings, saveSettings } = useAppContext();
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <h1 class="text-3xl font-extrabold lg:hidden">Configurações</h1>
      <p class="text-slate-500 mt-1 mb-7 lg:hidden">Controle a conexão e as regras da automação.</p>
      <div class="settings-layout">
        <WhatsappPanel />
        <AutomationPanel />
        <AiSettingsPanel />
        <HumanSettingsPanel />
        <AppearancePanel />
      </div>
      <div class="flex justify-end mt-6">
        <button class="btn" :disabled="busy" :aria-busy="busy" @click="saveSettings">
          <LoaderCircle v-if="busy" :size="17" class="spin" />
          <Check v-else :size="17" class="inline mr-1" />
          {{ busy ? 'Salvando…' : 'Salvar configurações' }}
        </button>
      </div>
    </div>
  </section>
</template>

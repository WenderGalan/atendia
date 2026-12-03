<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Bot,
  Check,
  Hand,
  LoaderCircle,
  MessageCircle,
  Paintbrush,
  Sparkles,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import WhatsappPanel from '@/components/settings/WhatsappPanel.vue';
import AutomationPanel from '@/components/settings/AutomationPanel.vue';
import AiSettingsPanel from '@/components/settings/AiSettingsPanel.vue';
import HumanSettingsPanel from '@/components/settings/HumanSettingsPanel.vue';
import AppearancePanel from '@/components/settings/AppearancePanel.vue';

const { busy, settings, saveSettings } = useAppContext();

const tabs = [
  { id: 'connection', label: 'Conexão', icon: MessageCircle },
  { id: 'automation', label: 'Automação', icon: Bot },
  { id: 'ai', label: 'Inteligência artificial', icon: Sparkles },
  { id: 'human', label: 'Atendimento humano', icon: Hand },
  { id: 'appearance', label: 'Aparência', icon: Paintbrush },
] as const;

type SettingsTab = (typeof tabs)[number]['id'];

const activeTab = ref<SettingsTab>('connection');
const saveTabs: SettingsTab[] = ['automation', 'ai', 'human'];
const showSave = computed(() => !!settings.value && saveTabs.includes(activeTab.value));

function onTabKeydown(event: KeyboardEvent) {
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
    return;
  event.preventDefault();
  const current = tabs.findIndex((tab) => tab.id === activeTab.value);
  let next = current;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tabs.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
    next = (current - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else next = tabs.length - 1;
  activeTab.value = tabs[next].id;
  const tablist = (event.currentTarget as HTMLElement).closest('[role="tablist"]');
  tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
}
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <h1 class="text-3xl font-extrabold lg:hidden">Configurações</h1>
      <p class="text-slate-500 mt-1 mb-7 lg:hidden">Controle a conexão e as regras da automação.</p>
      <div class="settings-tabs" role="tablist" aria-label="Seções de configurações">
        <button
          v-for="tab in tabs"
          :id="`settings-tab-${tab.id}`"
          :key="tab.id"
          class="settings-tab"
          :class="{ active: activeTab === tab.id }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`settings-panel-${tab.id}`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @click="activeTab = tab.id"
          @keydown="onTabKeydown"
        >
          <component :is="tab.icon" :size="18" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
      <div
        v-for="tab in tabs"
        v-show="activeTab === tab.id"
        :id="`settings-panel-${tab.id}`"
        :key="tab.id"
        class="settings-panel"
        role="tabpanel"
        :aria-labelledby="`settings-tab-${tab.id}`"
      >
        <WhatsappPanel v-if="tab.id === 'connection'" />
        <AutomationPanel v-else-if="tab.id === 'automation'" />
        <AiSettingsPanel v-else-if="tab.id === 'ai'" />
        <HumanSettingsPanel v-else-if="tab.id === 'human'" />
        <AppearancePanel v-else />
      </div>
      <div v-if="showSave" class="settings-save-bar">
        <p class="help-text">As alterações são aplicadas depois de salvar.</p>
        <button class="btn" :disabled="busy" :aria-busy="busy" @click="saveSettings">
          <LoaderCircle v-if="busy" :size="17" class="spin" />
          <Check v-else :size="17" />
          {{ busy ? 'Salvando…' : 'Salvar configurações' }}
        </button>
      </div>
    </div>
  </section>
</template>

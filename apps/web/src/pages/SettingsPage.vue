<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { Check, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { settingsSections, type SettingsSection } from '@/config/settingsSections';
import WhatsappPanel from '@/components/settings/WhatsappPanel.vue';
import AutomationPanel from '@/components/settings/AutomationPanel.vue';
import OrdersSettingsPanel from '@/components/settings/OrdersSettingsPanel.vue';
import DeliverySettingsPanel from '@/components/settings/DeliverySettingsPanel.vue';
import PaymentSettingsPanel from '@/components/settings/PaymentSettingsPanel.vue';
import AiSettingsPanel from '@/components/settings/AiSettingsPanel.vue';
import HumanSettingsPanel from '@/components/settings/HumanSettingsPanel.vue';
import NotificationsSettingsPanel from '@/components/settings/NotificationsSettingsPanel.vue';
import AppearancePanel from '@/components/settings/AppearancePanel.vue';

const { busy, settings, saveSettings, settingsSection } = useAppContext();
const root = ref<HTMLElement | null>(null);

const tabs = settingsSections;
const saveTabs: SettingsSection[] = [
  'automation',
  'orders',
  'delivery',
  'payment',
  'ai',
  'human',
  'notifications',
];
const showSave = computed(() => !!settings.value && saveTabs.includes(settingsSection.value));

function selectSection(section: SettingsSection) {
  settingsSection.value = section;
  void nextTick(() => root.value?.scrollTo({ top: 0 }));
}

function onTabKeydown(event: KeyboardEvent) {
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
    return;
  event.preventDefault();
  const current = tabs.findIndex((tab) => tab.id === settingsSection.value);
  let next = current;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tabs.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
    next = (current - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else next = tabs.length - 1;
  selectSection(tabs[next].id);
  const tablist = (event.currentTarget as HTMLElement).closest('[role="tablist"]');
  tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
}
</script>

<template>
  <section ref="root" class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="settings-tabs" role="tablist" aria-label="Seções de configurações">
        <button
          v-for="tab in tabs"
          :id="`settings-tab-${tab.id}`"
          :key="tab.id"
          class="settings-tab"
          :class="{ active: settingsSection === tab.id }"
          type="button"
          role="tab"
          :aria-selected="settingsSection === tab.id"
          :aria-controls="`settings-panel-${tab.id}`"
          :tabindex="settingsSection === tab.id ? 0 : -1"
          @click="selectSection(tab.id)"
          @keydown="onTabKeydown"
        >
          <component :is="tab.icon" :size="18" aria-hidden="true" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <div
        v-for="tab in tabs"
        v-show="settingsSection === tab.id"
        :id="`settings-panel-${tab.id}`"
        :key="tab.id"
        class="settings-panel"
        role="tabpanel"
        :aria-labelledby="`settings-tab-${tab.id}`"
      >
        <WhatsappPanel v-if="tab.id === 'connection'" />
        <AutomationPanel v-else-if="tab.id === 'automation'" />
        <OrdersSettingsPanel v-else-if="tab.id === 'orders'" />
        <DeliverySettingsPanel v-else-if="tab.id === 'delivery'" />
        <PaymentSettingsPanel v-else-if="tab.id === 'payment'" />
        <AiSettingsPanel v-else-if="tab.id === 'ai'" />
        <HumanSettingsPanel v-else-if="tab.id === 'human'" />
        <NotificationsSettingsPanel v-else-if="tab.id === 'notifications'" />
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

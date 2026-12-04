<script setup lang="ts">
import { ref, watch } from 'vue';
import { ChevronDown, Settings as SettingsIcon } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { settingsSections, type SettingsSection } from '@/config/settingsSections';

const { page, settingsSection, setPage } = useAppContext();
const open = ref(page.value === 'settings');

watch(page, (value) => {
  if (value === 'settings') open.value = true;
});

function selectSection(section: SettingsSection) {
  settingsSection.value = section;
  open.value = true;
  setPage('settings');
}
</script>

<template>
  <div class="side-group">
    <button
      class="side-link"
      :class="{ active: page === 'settings' }"
      type="button"
      :aria-expanded="open"
      aria-controls="settings-subnav"
      @click="open = !open"
    >
      <SettingsIcon :size="19" />
      Configurações
      <ChevronDown :size="16" class="side-chevron" :class="{ open }" aria-hidden="true" />
    </button>
    <div v-show="open" id="settings-subnav" class="side-subnav">
      <button
        v-for="section in settingsSections"
        :key="section.id"
        class="side-sublink"
        :class="{ active: page === 'settings' && settingsSection === section.id }"
        type="button"
        @click="selectSection(section.id)"
      >
        <component :is="section.icon" :size="16" aria-hidden="true" />
        {{ section.label }}
      </button>
    </div>
  </div>
</template>

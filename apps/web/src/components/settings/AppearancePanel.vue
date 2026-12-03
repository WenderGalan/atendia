<script setup lang="ts">
import { Monitor, Moon, Paintbrush, Sun } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const { themeMode, resolvedTheme, setThemeMode } = useAppContext();

const options = [
  { value: 'system', label: 'Sistema', hint: 'Segue o aparelho', icon: Monitor },
  { value: 'light', label: 'Claro', hint: 'Sempre claro', icon: Sun },
  { value: 'dark', label: 'Escuro', hint: 'Sempre escuro', icon: Moon },
] as const;
</script>

<template>
  <div class="panel settings-card appearance-card">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Paintbrush :size="20" />
      Aparência e personalização
    </h2>
    <p class="help-text">
      Escolha o tema da interface. No modo Sistema, o AtendIA acompanha automaticamente o tema claro
      ou escuro do seu dispositivo.
    </p>
    <div class="theme-options" role="group" aria-label="Tema da interface">
      <button
        v-for="option in options"
        :key="option.value"
        class="theme-option"
        :class="{ selected: themeMode === option.value }"
        type="button"
        :aria-pressed="themeMode === option.value"
        @click="setThemeMode(option.value)"
      >
        <component :is="option.icon" :size="18" aria-hidden="true" />
        <span>{{ option.label }}</span>
        <small>{{ option.hint }}</small>
      </button>
    </div>
    <p class="appearance-current">
      Tema em uso:
      <strong>{{ resolvedTheme === 'dark' ? 'Escuro' : 'Claro' }}</strong>
    </p>
  </div>
</template>

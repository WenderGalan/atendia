<script setup lang="ts">
import type { Component } from 'vue';

withDefaults(
  defineProps<{
    label: string;
    hint: string;
    value: number;
    tone: 'waiting' | 'review' | 'delivery';
    icon: Component;
    loading?: boolean;
    ariaLabel?: string;
  }>(),
  { loading: false, ariaLabel: '' },
);
defineEmits<{ (event: 'open'): void }>();
</script>

<template>
  <button
    type="button"
    class="attention-card"
    :class="`is-${tone}`"
    :aria-label="loading ? `Carregando ${label}` : ariaLabel || `${value} ${label}. ${hint}`"
    :aria-busy="loading"
    @click="$emit('open')"
  >
    <span class="attention-top">
      <span class="attention-value">{{ loading ? '—' : value }}</span>
      <span class="attention-icon" aria-hidden="true">
        <component :is="icon" :size="20" />
      </span>
    </span>
    <span class="attention-copy">
      <strong>{{ label }}</strong>
      <small>{{ hint }}</small>
    </span>
  </button>
</template>

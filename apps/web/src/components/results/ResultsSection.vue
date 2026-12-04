<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next';

withDefaults(
  defineProps<{
    title: string;
    note?: string;
    actionLabel?: string;
  }>(),
  { note: '', actionLabel: '' },
);
defineEmits<{ (event: 'action'): void }>();
</script>

<template>
  <section class="results-section">
    <header class="results-section-head">
      <div>
        <h2>{{ title }}</h2>
        <p v-if="note">{{ note }}</p>
      </div>
      <button v-if="actionLabel" type="button" class="text-action" @click="$emit('action')">
        {{ actionLabel }}
        <ArrowRight :size="14" aria-hidden="true" />
      </button>
    </header>
    <slot />
  </section>
</template>

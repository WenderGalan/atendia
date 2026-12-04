<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next';
import type { Component } from 'vue';

withDefaults(
  defineProps<{
    title: string;
    note?: string;
    count?: number;
    actionLabel?: string;
    emptyTitle: string;
    emptyHint: string;
    emptyActionLabel?: string;
    emptyActionIcon?: Component;
    loading?: boolean;
    hasItems: boolean;
  }>(),
  {
    note: '',
    count: 0,
    actionLabel: '',
    emptyActionLabel: '',
    loading: false,
  },
);
defineEmits<{ (event: 'action'): void; (event: 'empty-action'): void }>();
</script>

<template>
  <section class="queue-card">
    <header class="queue-head">
      <div class="queue-title">
        <h2>{{ title }}</h2>
        <span v-if="count" class="queue-count">{{ count }}</span>
      </div>
      <button v-if="actionLabel" type="button" class="queue-action" @click="$emit('action')">
        {{ actionLabel }}
        <ArrowRight :size="15" aria-hidden="true" />
      </button>
    </header>
    <p v-if="note" class="queue-note">{{ note }}</p>
    <div
      v-if="loading && !hasItems"
      class="queue-skeleton"
      role="status"
      aria-label="Carregando lista"
    >
      <span v-for="index in 2" :key="index"></span>
    </div>
    <div v-else-if="!hasItems" class="queue-empty">
      <p class="queue-empty-title">{{ emptyTitle }}</p>
      <p class="queue-empty-hint">{{ emptyHint }}</p>
      <button
        v-if="emptyActionLabel"
        type="button"
        class="btn btn-soft"
        @click="$emit('empty-action')"
      >
        {{ emptyActionLabel }}
        <component :is="emptyActionIcon || ArrowRight" :size="16" aria-hidden="true" />
      </button>
    </div>
    <div v-else class="queue-list">
      <slot />
    </div>
  </section>
</template>

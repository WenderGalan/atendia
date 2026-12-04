<script setup lang="ts">
type LedgerItem = {
  label: string;
  value: number;
  hint?: string;
  tone?: 'teal' | 'amber' | 'blue' | 'red';
  snapshot?: boolean;
};

defineProps<{ items: LedgerItem[] }>();

const format = (value: number) => new Intl.NumberFormat('pt-BR').format(value || 0);
</script>

<template>
  <dl class="results-ledger">
    <div
      v-for="item in items"
      :key="item.label"
      class="results-ledger-row"
      :class="item.tone ? `is-${item.tone}` : ''"
    >
      <dt>
        <span>{{ item.label }}</span>
        <small v-if="item.hint">{{ item.hint }}</small>
      </dt>
      <dd>
        <strong>{{ format(item.value) }}</strong>
        <span v-if="item.snapshot" class="results-snapshot">agora</span>
      </dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import AccountPanel from '@/components/settings/AccountPanel.vue';
import SecurityPanel from '@/components/settings/SecurityPanel.vue';
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <div class="account-page">
        <AccountPanel />
        <SecurityPanel />
      </div>
    </div>
  </section>
</template>

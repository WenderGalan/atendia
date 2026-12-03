<script setup lang="ts">
import AccountPanel from '@/components/settings/AccountPanel.vue';
import SecurityPanel from '@/components/settings/SecurityPanel.vue';
</script>

<template>
  <section class="flex-1 overflow-auto p-5 lg:p-8">
    <div class="max-w-6xl mx-auto">
      <h1 class="text-3xl font-extrabold lg:hidden">Minha conta</h1>
      <p class="text-slate-500 mt-1 mb-7 lg:hidden">
        Edite seus dados de acesso e a segurança da conta.
      </p>
      <div class="account-page">
        <AccountPanel />
        <SecurityPanel />
      </div>
    </div>
  </section>
</template>

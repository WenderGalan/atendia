<script setup lang="ts">
import { ref } from 'vue';
import { KeyRound, LoaderCircle, ShieldCheck } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

const { passwordSaving, changePassword } = useAppContext();

const currentPassword = ref(''),
  newPassword = ref(''),
  confirmPassword = ref(''),
  formError = ref('');

function validate() {
  if (!currentPassword.value) return 'Informe a senha atual.';
  if (newPassword.value.length < 6) return 'A nova senha precisa ter pelo menos 6 caracteres.';
  if (newPassword.value === currentPassword.value)
    return 'A nova senha precisa ser diferente da atual.';
  if (newPassword.value !== confirmPassword.value) return 'As senhas novas não coincidem.';
  return '';
}

async function submit() {
  if (passwordSaving.value) return;
  formError.value = validate();
  if (formError.value) return;
  const changed = await changePassword(currentPassword.value, newPassword.value);
  if (!changed) return;
  currentPassword.value = '';
  newPassword.value = '';
  confirmPassword.value = '';
}
</script>

<template>
  <form class="panel settings-card security-card" novalidate @submit.prevent="submit">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <ShieldCheck :size="20" />
      Segurança
    </h2>
    <p class="help-text security-intro">
      Troque a senha de acesso ao painel. Ao confirmar, os outros dispositivos conectados precisarão
      entrar novamente com a nova senha.
    </p>
    <div class="security-fields">
      <div>
        <label class="label" for="security-current">Senha atual</label>
        <input
          id="security-current"
          v-model="currentPassword"
          class="field"
          type="password"
          maxlength="200"
          autocomplete="current-password"
          required
        />
      </div>
      <div>
        <label class="label" for="security-new">Nova senha</label>
        <input
          id="security-new"
          v-model="newPassword"
          class="field"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          required
        />
        <p class="help-text">Use pelo menos 6 caracteres.</p>
      </div>
      <div>
        <label class="label" for="security-confirm">Confirmar nova senha</label>
        <input
          id="security-confirm"
          v-model="confirmPassword"
          class="field"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          required
        />
      </div>
      <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>
    </div>
    <div class="account-actions">
      <button class="btn" type="submit" :disabled="passwordSaving" :aria-busy="passwordSaving">
        <LoaderCircle v-if="passwordSaving" :size="17" class="spin" />
        <KeyRound v-else :size="17" />
        {{ passwordSaving ? 'Alterando…' : 'Alterar senha' }}
      </button>
    </div>
  </form>
</template>

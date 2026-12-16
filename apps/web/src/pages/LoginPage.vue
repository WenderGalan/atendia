<script setup lang="ts">
import { LogIn, UserRound, Eye, EyeOff, LockKeyhole, LoaderCircle, Info } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import { DEMO_MODE } from '@/demo/flag';
const { login, password, showPassword, error, busy, signIn } = useAppContext();

function submitLogin(event: SubmitEvent) {
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  signIn({
    login: String(data.get('login') || login.value).trim(),
    password: String(data.get('password') || password.value),
  });
}
</script>

<template>
  <div class="login-layout">
    <section class="login-brand">
      <div class="login-brand-inner">
        <img src="/logo-ui.png" alt="Símbolo do AtendIA" class="login-logo" />
        <div class="brand-word login-word">
          Atend
          <span>IA</span>
        </div>
        <p>Atendimento próximo, com a agilidade da inteligência artificial.</p>
      </div>
    </section>
    <section class="login-form-wrap">
      <div class="login-card panel">
        <div class="mobile-login-brand">
          <img src="/logo-ui.png" alt="" />
          <div class="brand-word">
            Atend
            <span>IA</span>
          </div>
        </div>
        <div class="login-heading">
          <h1>Bem-vindo de volta</h1>
          <p>Entre para acompanhar suas conversas.</p>
        </div>
        <div v-if="DEMO_MODE" class="demo-note" role="note">
          <Info :size="18" aria-hidden="true" />
          <p>
            <b>Modo demonstração.</b>
            Os dados são fictícios. Entre com qualquer usuário e senha para explorar o painel.
          </p>
        </div>
        <form @submit.prevent="submitLogin" class="login-form">
          <div class="login-field">
            <label for="login">Login</label>
            <div class="login-input-wrap">
              <UserRound :size="19" aria-hidden="true" />
              <input
                id="login"
                name="login"
                class="field"
                v-model="login"
                autocomplete="username"
                placeholder="Seu usuário"
                required
              />
            </div>
          </div>
          <div class="login-field">
            <label for="password">Senha</label>
            <div class="login-input-wrap password-wrap">
              <LockKeyhole :size="19" aria-hidden="true" />
              <input
                id="password"
                name="password"
                class="field"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="Sua senha"
                required
              />
              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" :size="19" />
                <Eye v-else :size="19" />
              </button>
            </div>
            <p class="help-text">Para novas contas, a senha precisa ter pelo menos 6 caracteres.</p>
          </div>
          <p v-if="error" class="login-error" role="alert">{{ error }}</p>
          <button class="btn login-submit" :disabled="busy">
            <LoaderCircle v-if="busy" :size="19" class="spin" aria-hidden="true" />
            <LogIn v-else :size="19" aria-hidden="true" />
            <span>{{ busy ? 'Entrando...' : 'Entrar' }}</span>
          </button>
        </form>
      </div>
    </section>
  </div>
</template>

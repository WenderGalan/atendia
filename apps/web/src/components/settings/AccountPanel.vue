<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, LoaderCircle, Trash2, Upload, UserRound } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

const { me, accountSaving, saveAccount } = useAppContext();

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

const form = ref({ name: '', login: '', avatar: '' }),
  errors = ref<Partial<Record<'name' | 'login', string>>>({}),
  avatarInput = ref<HTMLInputElement | null>(null),
  avatarBusy = ref(false),
  avatarError = ref('');

const initials = computed(() =>
  (form.value.name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join(''),
);

function reset() {
  const user = me.value || {};
  form.value = {
    name: user.name || '',
    login: user.login || '',
    avatar: user.avatar || '',
  };
  errors.value = {};
  avatarError.value = '';
}

watch(() => me.value?.id, reset, { immediate: true });

function validate() {
  const next: typeof errors.value = {};
  const name = form.value.name.trim(),
    login = form.value.login.trim();
  if (name.length < 2) next.name = 'Informe seu nome.';
  if (!/^[a-z0-9._-]{3,40}$/i.test(login))
    next.login = 'Use de 3 a 40 letras, números, ponto, hífen ou sublinhado.';
  errors.value = next;
  return !Object.keys(next).length;
}

async function submit() {
  if (accountSaving.value) return;
  if (!validate()) return;
  const saved = await saveAccount({
    name: form.value.name.trim(),
    login: form.value.login.trim().toLowerCase(),
    avatar: form.value.avatar,
  });
  if (saved) reset();
}

function pickAvatar() {
  avatarError.value = '';
  avatarInput.value?.click();
}

function resizeAvatar(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error('Não foi possível preparar a imagem.'));
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, 256, 256);
      context.drawImage(
        image,
        Math.max(0, (image.width - side) / 2),
        Math.max(0, (image.height - side) / 2),
        side,
        side,
        0,
        0,
        256,
        256,
      );
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler esta imagem.'));
    };
    image.src = url;
  });
}

async function onAvatarChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    avatarError.value = 'Escolha um arquivo de imagem.';
    return;
  }
  if (file.size > MAX_SOURCE_BYTES) {
    avatarError.value = 'A imagem pode ter no máximo 8 MB.';
    return;
  }
  avatarBusy.value = true;
  avatarError.value = '';
  try {
    form.value.avatar = await resizeAvatar(file);
  } catch (e) {
    avatarError.value = (e as Error).message;
  } finally {
    avatarBusy.value = false;
  }
}

function removeAvatar() {
  form.value.avatar = '';
  avatarError.value = '';
}
</script>

<template>
  <form class="panel settings-card account-card" novalidate @submit.prevent="submit">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <UserRound :size="20" />
      Dados do perfil
    </h2>
    <p class="help-text account-intro">
      Personalize seu nome, usuário de acesso e a foto que aparece no menu.
    </p>
    <div class="account-avatar-row">
      <span class="account-avatar-preview" aria-hidden="true">
        <img v-if="form.avatar" :src="form.avatar" alt="" />
        <span v-else>{{ initials || '?' }}</span>
      </span>
      <div class="account-avatar-copy">
        <b>Foto do perfil</b>
        <p class="help-text">A imagem aparece no seu menu lateral. Use uma foto quadrada.</p>
        <div class="account-avatar-actions">
          <button
            class="btn btn-soft"
            type="button"
            :disabled="accountSaving || avatarBusy"
            :aria-busy="avatarBusy"
            @click="pickAvatar"
          >
            <LoaderCircle v-if="avatarBusy" :size="17" class="spin" />
            <Upload v-else :size="17" />
            {{ avatarBusy ? 'Preparando…' : form.avatar ? 'Trocar foto' : 'Enviar foto' }}
          </button>
          <button
            v-if="form.avatar"
            class="btn btn-danger"
            type="button"
            :disabled="accountSaving || avatarBusy"
            @click="removeAvatar"
          >
            <Trash2 :size="17" />
            Remover
          </button>
          <input
            ref="avatarInput"
            class="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            @change="onAvatarChange"
          />
        </div>
        <p v-if="avatarError" class="field-error" role="alert">{{ avatarError }}</p>
      </div>
    </div>
    <div class="account-fields">
      <div>
        <label class="label" for="account-name">Nome</label>
        <input
          id="account-name"
          v-model="form.name"
          class="field"
          type="text"
          maxlength="80"
          autocomplete="name"
          required
        />
        <p v-if="errors.name" class="field-error" role="alert">{{ errors.name }}</p>
      </div>
      <div>
        <label class="label" for="account-login">Usuário de acesso</label>
        <input
          id="account-login"
          v-model="form.login"
          class="field"
          type="text"
          maxlength="40"
          autocomplete="username"
          required
        />
        <p class="help-text">Use este usuário para entrar no painel.</p>
        <p v-if="errors.login" class="field-error" role="alert">{{ errors.login }}</p>
      </div>
    </div>
    <div class="account-actions">
      <button class="btn" type="submit" :disabled="accountSaving" :aria-busy="accountSaving">
        <LoaderCircle v-if="accountSaving" :size="17" class="spin" />
        <Check v-else :size="17" />
        {{ accountSaving ? 'Salvando…' : 'Salvar alterações' }}
      </button>
    </div>
  </form>
</template>

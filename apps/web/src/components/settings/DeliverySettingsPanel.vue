<script setup lang="ts">
import { computed } from 'vue';
import { BadgeCheck, Clock3, Copy, KeyRound, MapPin, Truck, Webhook } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import AddressAutocomplete from '@/components/common/AddressAutocomplete.vue';
import DeliveryNotificationSettings from '@/components/settings/DeliveryNotificationSettings.vue';

const { settings, me, showToast } = useAppContext();
const uberReady = computed(() => !!settings.value?.deliveryQuoteConfigured);
const secretSet = computed(() => !!settings.value?.uberClientSecretSet);
const webhookSecretSet = computed(() => !!settings.value?.uberWebhookSecretSet);
const storeAddressIncompleteForUber = computed(() => {
  if (!settings.value?.deliveryQuoteEnabled) return false;
  return String(settings.value.storeAddress.postalCode || '').replace(/\D/g, '').length < 8;
});
const webhookUrl = computed(
  () => `${window.location.origin}/api/webhooks/uber?u=${encodeURIComponent(me.value?.id || '')}`,
);

async function copyWebhookUrl() {
  try {
    await navigator.clipboard.writeText(webhookUrl.value);
    showToast('success', 'URL do webhook copiada.');
  } catch {
    showToast('error', 'Não foi possível copiar a URL.');
  }
}

function fillStoreAddress(value: {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
}) {
  if (!settings.value) return;
  settings.value.storeAddress.street = value.street;
  settings.value.storeAddress.number = value.number;
  settings.value.storeAddress.neighborhood = value.neighborhood;
  settings.value.storeAddress.city = value.city;
  settings.value.storeAddress.state = value.state;
  settings.value.storeAddress.postalCode = value.postalCode;
}
</script>

<template>
  <div v-if="settings" class="panel settings-card">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Truck :size="20" />
      Entrega
    </h2>
    <p class="help-text orders-settings-intro">
      Configure a cotação de entrega e o endereço de retirada da loja. A cotação consulta o provedor
      no momento da revisão do pedido; nenhum valor é inventado pela IA.
    </p>

    <label class="settings-toggle">
      <input type="checkbox" v-model="settings.deliveryQuoteEnabled" />
      <span>
        <b>Habilitar cotação de entrega</b>
        <small>Mostra o valor e o prazo da entrega no pedido e permite cotar um endereço.</small>
      </span>
    </label>

    <div class="delivery-providers">
      <section class="delivery-provider-card">
        <header>
          <div>
            <h3>
              <Truck :size="17" />
              Uber Direct
            </h3>
            <p>Entrega de pacotes. Credenciais do Direct Dashboard.</p>
          </div>
          <span class="delivery-provider-badge" :class="{ ready: uberReady }">
            <BadgeCheck v-if="uberReady" :size="14" />
            {{ uberReady ? 'Configurado' : 'Configuração pendente' }}
          </span>
        </header>
        <div class="delivery-credentials">
          <div>
            <label class="label" for="uber-customer-id">Customer ID</label>
            <input
              id="uber-customer-id"
              class="field"
              v-model="settings.uberCustomerId"
              maxlength="200"
              autocomplete="off"
            />
          </div>
          <div>
            <label class="label" for="uber-client-id">Client ID</label>
            <input
              id="uber-client-id"
              class="field"
              v-model="settings.uberClientId"
              maxlength="200"
              autocomplete="off"
            />
          </div>
          <div class="delivery-secret">
            <label class="label" for="uber-client-secret">Client Secret</label>
            <div class="delivery-secret-field">
              <KeyRound :size="15" aria-hidden="true" />
              <input
                id="uber-client-secret"
                class="field"
                type="password"
                v-model="settings.uberClientSecret"
                maxlength="300"
                autocomplete="new-password"
                :placeholder="secretSet ? '•••••••• (deixe em branco para manter)' : ''"
              />
            </div>
            <p class="help-text">
              O segredo fica somente no servidor e nunca é exibido de volta. Deixe em branco para
              manter o valor atual.
            </p>
          </div>
        </div>
        <label class="settings-toggle">
          <input type="checkbox" v-model="settings.uberTestMode" />
          <span>
            <b>Modo teste (Robo Courier)</b>
            <small>
              Usa o entregador simulado da Uber, que avança os status automaticamente. Use somente
              com credenciais de teste.
            </small>
          </span>
        </label>
        <div class="delivery-webhook">
          <div class="delivery-address-heading">
            <Webhook :size="18" aria-hidden="true" />
            <div>
              <b>Webhook de status</b>
              <p class="help-text">
                Atualiza a entrega automaticamente quando a Uber muda o status. Configure a URL e a
                signing key no Uber Direct Dashboard → Webhooks.
              </p>
            </div>
          </div>
          <div class="delivery-webhook-grid">
            <div class="delivery-webhook-url">
              <label class="label" for="uber-webhook-url">URL do webhook</label>
              <div class="delivery-secret-field">
                <input
                  id="uber-webhook-url"
                  class="field"
                  :value="webhookUrl"
                  readonly
                  @focus="($event.target as HTMLInputElement).select()"
                />
                <button
                  class="icon-button"
                  type="button"
                  aria-label="Copiar URL do webhook"
                  @click="copyWebhookUrl"
                >
                  <Copy :size="15" />
                </button>
              </div>
              <p class="help-text">
                Em teste local, use uma URL pública (por exemplo, um túnel) porque a Uber precisa
                alcançar esta API.
              </p>
            </div>
            <div>
              <label class="label" for="uber-webhook-secret">Signing key</label>
              <input
                id="uber-webhook-secret"
                class="field"
                type="password"
                v-model="settings.uberWebhookSecret"
                maxlength="300"
                autocomplete="new-password"
                :placeholder="webhookSecretSet ? '•••••••• (deixe em branco para manter)' : ''"
              />
              <p class="help-text">Fica somente no servidor.</p>
            </div>
          </div>
          <p v-if="!webhookSecretSet" class="field-error" role="status">
            Webhook pendente: cole a signing key criada no Uber Direct Dashboard e salve para
            receber as atualizações automáticas.
          </p>
          <p v-else class="help-text">
            Webhook configurado. A Uber atualizará o status automaticamente quando houver mudança.
          </p>
        </div>
      </section>
    </div>

    <div class="delivery-address">
      <div class="delivery-address-heading">
        <MapPin :size="18" aria-hidden="true" />
        <div>
          <b>Endereço de retirada (remetente)</b>
          <p class="help-text">
            Usado como ponto de coleta na cotação. Preencha rua, número, bairro, cidade e CEP. A UF
            padrão é MS; informe outra se necessário.
          </p>
        </div>
      </div>
      <AddressAutocomplete @select="fillStoreAddress" />
      <div class="delivery-address-grid">
        <div class="delivery-address-street">
          <label class="label" for="store-street">Rua</label>
          <input
            id="store-street"
            class="field"
            v-model="settings.storeAddress.street"
            maxlength="200"
          />
        </div>
        <div class="delivery-address-number">
          <label class="label" for="store-number">Número</label>
          <input
            id="store-number"
            class="field"
            v-model="settings.storeAddress.number"
            maxlength="40"
          />
        </div>
        <div class="delivery-address-complement">
          <label class="label" for="store-complement">Complemento</label>
          <input
            id="store-complement"
            class="field"
            v-model="settings.storeAddress.complement"
            maxlength="120"
          />
        </div>
        <div class="delivery-address-neighborhood">
          <label class="label" for="store-neighborhood">Bairro</label>
          <input
            id="store-neighborhood"
            class="field"
            v-model="settings.storeAddress.neighborhood"
            maxlength="120"
          />
        </div>
        <div class="delivery-address-city">
          <label class="label" for="store-city">Cidade</label>
          <input
            id="store-city"
            class="field"
            v-model="settings.storeAddress.city"
            maxlength="120"
          />
        </div>
        <div class="delivery-address-state">
          <label class="label" for="store-state">UF</label>
          <input
            id="store-state"
            class="field"
            v-model="settings.storeAddress.state"
            maxlength="60"
          />
        </div>
        <div class="delivery-address-postal">
          <label class="label" for="store-postal">CEP *</label>
          <input
            id="store-postal"
            class="field"
            v-model="settings.storeAddress.postalCode"
            maxlength="20"
          />
        </div>
        <div class="delivery-address-reference">
          <label class="label" for="store-reference">Referência</label>
          <input
            id="store-reference"
            class="field"
            v-model="settings.storeAddress.reference"
            maxlength="200"
          />
        </div>
      </div>
      <p v-if="storeAddressIncompleteForUber" class="field-error" role="alert">
        Informe o CEP da loja para habilitar a cotação pela Uber.
      </p>
      <p class="help-text delivery-address-note">
        <Clock3 :size="14" aria-hidden="true" />
        A cotação usa este endereço e o endereço de entrega do pedido. O cliente não vê o endereço
        da loja na cotação.
      </p>
    </div>
    <DeliveryNotificationSettings />
  </div>
</template>

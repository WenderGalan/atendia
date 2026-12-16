<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  BadgeCheck,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  LoaderCircle,
  PlugZap,
  Webhook,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

const { settings, showToast } = useAppContext();
const testing = ref(false);
const testResult = ref('');
const connected = computed(() => !!settings.value?.mercadoPagoAccountLabel);
const configured = computed(() => !!settings.value?.mercadoPagoConfigured);
const webhookUrl = computed(() => String(settings.value?.mercadoPagoWebhookUrl || ''));
const hasConnection = computed(() => !!settings.value?.mercadoPagoConnectionId);
const publicApiConfigured = computed(() => !!settings.value?.mercadoPagoPublicApiConfigured);
const environmentLabel = computed(() =>
  settings.value?.mercadoPagoEnvironment === 'test' ? 'Ambiente de testes' : 'Produção',
);

async function copyWebhookUrl() {
  try {
    await navigator.clipboard.writeText(webhookUrl.value);
    showToast('success', 'URL do webhook copiada.');
  } catch {
    showToast('error', 'Não foi possível copiar a URL.');
  }
}

async function testConnection() {
  if (testing.value) return;
  testing.value = true;
  testResult.value = '';
  try {
    const response = await fetch('/api/payments/provider/test', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accessToken: String(settings.value?.mercadoPagoAccessToken || '').trim() || undefined,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Não foi possível testar a conexão.');
    testResult.value = `Conexão válida com ${body.account.label}. Salve as configurações para aplicar.`;
    showToast('success', 'Credencial do Mercado Pago validada.');
  } catch (error) {
    showToast('error', (error as Error).message);
  } finally {
    testing.value = false;
  }
}
</script>

<template>
  <div v-if="settings" class="panel settings-card payment-settings-card">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <CreditCard :size="20" />
      Pagamento
    </h2>
    <p class="help-text orders-settings-intro">
      Gere links do Checkout Pro com o total do pedido. O pagamento só é liberado depois de
      confirmado pelo Mercado Pago.
    </p>

    <label class="settings-toggle">
      <input
        type="checkbox"
        v-model="settings.mercadoPagoEnabled"
        :disabled="!settings.mercadoPagoEnabled && !configured"
      />
      <span>
        <b>Habilitar pagamento via Mercado Pago</b>
        <small>
          Permite gerar novas cobranças ao confirmar pedidos. Desligar não cancela links já
          enviados; eles continuam pagáveis e serão confirmados normalmente.
        </small>
      </span>
    </label>
    <p v-if="!configured" class="help-text">
      Salve um Access Token validado para gerar a URL do webhook. Depois cadastre a URL e a chave
      secreta no Mercado Pago para habilitar novas cobranças.
    </p>

    <details class="payment-setup-guide">
      <summary>Como conectar a conta do Mercado Pago</summary>
      <ol>
        <li>
          <a
            href="https://www.mercadopago.com.br/developers/panel/app"
            target="_blank"
            rel="noopener noreferrer"
          >
            Crie uma aplicação com Checkout Pro no painel do Mercado Pago
          </a>
          e copie o Access Token.
        </li>
        <li>Salve o Access Token aqui para gerar a URL do webhook.</li>
        <li>
          No Mercado Pago, cadastre essa URL para o evento
          <b>Pagamentos</b>
          e copie a chave secreta exibida.
        </li>
        <li>Cole a chave secreta aqui, salve e habilite o pagamento.</li>
      </ol>
      <p class="help-text">
        Para pagamentos reais, ative as credenciais de produção da aplicação. Em testes, use as
        credenciais e contas de teste do Mercado Pago. Pague com uma conta de comprador de teste
        diferente da vendedora, em janela anônima; não use sua conta real como comprador de teste.
      </p>
    </details>

    <section class="delivery-provider-card payment-provider-card">
      <header>
        <div>
          <h3>
            <CreditCard :size="17" />
            Mercado Pago
          </h3>
          <p>Credenciais da conta que receberá os pagamentos.</p>
        </div>
        <span class="delivery-provider-badge" :class="{ ready: connected }">
          <BadgeCheck v-if="connected" :size="14" />
          {{ connected ? 'Conta conectada' : 'Configuração pendente' }}
        </span>
      </header>
      <p v-if="connected" class="help-text">
        {{ settings.mercadoPagoAccountLabel }} · {{ environmentLabel }}
      </p>
      <div class="delivery-credentials">
        <div class="delivery-secret">
          <label class="label" for="mercado-pago-access-token">Access Token</label>
          <div class="delivery-secret-field">
            <KeyRound :size="15" aria-hidden="true" />
            <input
              id="mercado-pago-access-token"
              class="field"
              type="password"
              v-model="settings.mercadoPagoAccessToken"
              maxlength="500"
              autocomplete="new-password"
              :placeholder="
                settings.mercadoPagoAccessTokenSet ? '•••••••• (deixe em branco para manter)' : ''
              "
            />
          </div>
          <p class="help-text">
            Fica somente no servidor. Deixe em branco para manter a credencial atual. Trocar de
            conta não interrompe cobranças antigas.
          </p>
        </div>
      </div>
      <div class="payment-connection-test">
        <p v-if="testResult" class="help-text settings-success-message" role="status">
          <CheckCircle2 :size="15" aria-hidden="true" />
          <span>{{ testResult }}</span>
        </p>
        <button
          class="btn btn-light"
          type="button"
          :disabled="
            testing || (!settings.mercadoPagoAccessToken && !settings.mercadoPagoAccessTokenSet)
          "
          :aria-busy="testing"
          @click="testConnection"
        >
          <LoaderCircle v-if="testing" :size="16" class="spin" />
          <PlugZap v-else :size="16" />
          {{ testing ? 'Testando…' : 'Testar conexão' }}
        </button>
      </div>
    </section>

    <div class="delivery-webhook">
      <div class="delivery-address-heading">
        <Webhook :size="18" aria-hidden="true" />
        <div>
          <b>Webhook de pagamentos</b>
          <p class="help-text">
            Copie a URL e cadastre o evento de pagamentos no Mercado Pago. A chave secreta da
            notificação deve ser colada abaixo.
          </p>
        </div>
      </div>
      <div class="delivery-webhook-grid payment-webhook-grid">
        <div class="delivery-webhook-url">
          <label class="label" for="mercado-pago-webhook-url">URL do webhook</label>
          <div class="delivery-secret-field">
            <input
              id="mercado-pago-webhook-url"
              class="field"
              :value="webhookUrl"
              :placeholder="
                !hasConnection
                  ? 'Salve as credenciais para gerar a URL'
                  : !publicApiConfigured
                    ? 'Configure PUBLIC_API_URL no servidor'
                    : ''
              "
              readonly
              @focus="($event.target as HTMLInputElement).select()"
            />
            <button
              class="icon-button"
              type="button"
              aria-label="Copiar URL do webhook"
              :disabled="!webhookUrl"
              @click="copyWebhookUrl"
            >
              <Copy :size="15" />
            </button>
          </div>
          <p v-if="!hasConnection" class="help-text" role="status">
            Salve um Access Token válido para gerar a URL do webhook. A chave secreta será
            cadastrada depois, no Mercado Pago.
          </p>
          <p v-else-if="!publicApiConfigured" class="field-error" role="alert">
            O servidor não recebeu uma URL pública. Configure PUBLIC_API_URL no .env e reinicie a
            API antes de receber pagamentos.
          </p>
        </div>
        <div>
          <label class="label" for="mercado-pago-webhook-secret">Chave secreta do webhook</label>
          <input
            id="mercado-pago-webhook-secret"
            class="field"
            type="password"
            v-model="settings.mercadoPagoWebhookSecret"
            maxlength="300"
            autocomplete="new-password"
            :placeholder="
              settings.mercadoPagoWebhookSecretSet ? '•••••••• (deixe em branco para manter)' : ''
            "
          />
          <p class="help-text">
            Fica somente no servidor e confirma que o aviso veio do Mercado Pago.
          </p>
        </div>
        <div>
          <label class="label" for="payment-link-expiry">Validade dos novos links (minutos)</label>
          <input
            id="payment-link-expiry"
            class="field"
            type="number"
            min="15"
            max="10080"
            step="1"
            v-model.number="settings.mercadoPagoLinkExpiryMinutes"
          />
          <p class="help-text">
            De 15 minutos a 7 dias. Links já enviados mantêm o prazo com que foram criados.
          </p>
        </div>
      </div>
      <p v-if="settings.mercadoPagoWebhookVerifiedAt" class="help-text settings-success-message">
        <CheckCircle2 :size="15" aria-hidden="true" />
        A assinatura de uma notificação já foi confirmada.
      </p>
      <p v-else-if="settings.mercadoPagoWebhookSecretSet" class="help-text">
        Chave salva. Ainda não recebemos uma notificação com assinatura válida.
      </p>
    </div>
  </div>
</template>

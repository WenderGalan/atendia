<script setup lang="ts">
import {
  MessageCircle,
  RefreshCw,
  Link2,
  Unplug,
  CheckCircle2,
  TriangleAlert,
  LoaderCircle,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  error,
  busy,
  session,
  qr,
  pairingMode,
  pairingPhone,
  pairingCode,
  pairingError,
  qrLoading,
  qrMessage,
  statusRefreshing,
  online,
  whatsappState,
  whatsappSidebarLabel,
  connectedPhone,
  onPairingPhoneInput,
  sessionLabel,
  refreshWhatsappStatus,
  connectWhatsapp,
  loadQr,
  requestPairingCode,
  choosePairingMode,
  disconnectWhatsapp,
} = useAppContext();
</script>

<template>
  <div class="panel whatsapp-panel">
    <div class="whatsapp-layout">
      <div class="whatsapp-identity" :class="'whatsapp-identity--' + whatsappState">
        <div class="whatsapp-identity-top">
          <span class="whatsapp-brand-icon"><MessageCircle :size="25" /></span>
          <span class="whatsapp-live-badge">
            <span class="status-dot" :class="whatsappState"></span>
            {{ whatsappSidebarLabel }}
          </span>
        </div>
        <div>
          <p class="whatsapp-kicker">WhatsApp da loja</p>
          <h2>{{ online ? sessionLabel(session?.status) : 'Status indisponível' }}</h2>
          <p v-if="whatsappState === 'connected' && connectedPhone" class="whatsapp-number">
            {{ connectedPhone }}
          </p>
          <p v-else class="whatsapp-identity-description">
            {{
              whatsappState === 'pending'
                ? 'Conclua a conexão no celular para começar a atender.'
                : whatsappState === 'connected'
                  ? 'Pronto para receber e responder às conversas.'
                  : whatsappState === 'failed'
                    ? 'Verifique a conexão e tente novamente.'
                    : whatsappState === 'unknown'
                      ? 'Aguardando a verificação da conexão.'
                      : 'Conecte seu número para acompanhar as conversas.'
            }}
          </p>
        </div>
      </div>
      <div class="whatsapp-controls">
        <div class="whatsapp-controls-header">
          <div>
            <h3>Conexão do WhatsApp</h3>
            <p>Gerencie o número usado no atendimento.</p>
          </div>
          <button
            class="whatsapp-refresh"
            type="button"
            :disabled="busy || statusRefreshing"
            :aria-busy="statusRefreshing"
            aria-label="Verificar conexão do WhatsApp"
            title="Verificar conexão"
            @click="refreshWhatsappStatus"
          >
            <LoaderCircle v-if="statusRefreshing" :size="18" class="spin" />
            <RefreshCw v-else :size="18" />
          </button>
        </div>
        <div v-if="session?.status === 'SCAN_QR_CODE'" class="qr-area">
          <div class="pairing-tabs" role="group" aria-label="Forma de conexão">
            <button
              type="button"
              class="btn"
              :class="pairingMode === 'qr' ? '' : 'btn-light'"
              :disabled="busy"
              @click="choosePairingMode('qr')"
            >
              QR Code
            </button>
            <button
              type="button"
              class="btn"
              :class="pairingMode === 'code' ? '' : 'btn-light'"
              :disabled="busy"
              @click="choosePairingMode('code')"
            >
              Código no celular
            </button>
          </div>
          <div v-if="pairingMode === 'qr'" class="qr-content">
            <div class="qr-visual">
              <img v-if="qr" :src="qr" alt="QR Code para conectar o WhatsApp" class="qr-image" />
              <div v-else class="qr-placeholder">
                {{ qrLoading ? 'Carregando QR Code…' : 'Aguardando QR Code…' }}
              </div>
            </div>
            <div class="qr-instructions">
              <b>Leia o código com o celular</b>
              <p>
                No WhatsApp, abra Aparelhos conectados → Conectar um aparelho e aponte a câmera para
                o código.
              </p>
              <p>Se este painel estiver no mesmo celular, use “Código no celular”.</p>
              <button
                class="btn btn-soft"
                type="button"
                :disabled="qrLoading"
                :aria-busy="qrLoading"
                @click="loadQr"
              >
                <LoaderCircle v-if="qrLoading" :size="16" class="spin" />
                <RefreshCw v-else :size="16" />
                {{ qrLoading ? 'Atualizando…' : 'Atualizar QR Code' }}
              </button>
            </div>
          </div>
          <div v-else class="pairing-code-form">
            <label class="label" for="pairingPhone">Número com DDI e DDD</label>
            <input
              id="pairingPhone"
              :value="pairingPhone"
              @input="onPairingPhoneInput"
              class="field"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              maxlength="22"
              placeholder="+55 (67) 99999-9999"
              :disabled="busy"
            />
            <p class="help-text">
              No WhatsApp, abra Aparelhos conectados → Conectar um aparelho → Conectar com número de
              telefone. Digite o código exibido aqui.
            </p>
            <button
              class="btn btn-soft mt-3"
              type="button"
              :disabled="busy"
              :aria-busy="busy"
              @click="requestPairingCode"
            >
              <LoaderCircle v-if="busy" :size="16" class="spin" />
              {{ busy ? 'Gerando…' : pairingCode ? 'Gerar novo código' : 'Gerar código' }}
            </button>
            <p v-if="pairingCode" class="pairing-code" role="status">{{ pairingCode }}</p>
            <p v-if="pairingError" class="help-text pairing-error" role="alert">
              {{ pairingError }} Se não funcionar, tente o QR Code.
            </p>
          </div>
        </div>
        <div
          v-else-if="session?.status === 'WORKING'"
          class="whatsapp-guidance whatsapp-guidance--connected"
        >
          <CheckCircle2 :size="22" />
          <div>
            <b>Tudo pronto para atender</b>
            <p>O número está conectado. Você pode continuar usando o WhatsApp no celular.</p>
          </div>
        </div>
        <div v-else-if="whatsappState === 'pending'" class="whatsapp-guidance">
          <RefreshCw :size="22" class="spin" />
          <div>
            <b>Preparando a conexão</b>
            <p>
              Conclua a confirmação no celular. O QR Code ou o código de pareamento aparecerá quando
              estiver disponível.
            </p>
          </div>
        </div>
        <div
          v-else-if="session?.status === 'FAILED'"
          class="whatsapp-guidance whatsapp-guidance--failed"
        >
          <TriangleAlert :size="22" />
          <div>
            <b>A conexão falhou</b>
            <p>{{ session?.reason || 'Tente conectar novamente.' }}</p>
          </div>
        </div>
        <div v-else-if="whatsappState === 'unknown'" class="whatsapp-guidance">
          <RefreshCw :size="22" />
          <div>
            <b>Verificando a conexão</b>
            <p>
              Não foi possível confirmar o estado do WhatsApp. Use o botão acima para consultar
              novamente.
            </p>
          </div>
        </div>
        <div v-else class="whatsapp-guidance">
          <Link2 :size="22" />
          <div>
            <b>Conecte seu WhatsApp</b>
            <p>Após conectar, as conversas aparecerão no painel.</p>
          </div>
        </div>
        <p
          v-if="qrMessage && session?.status !== 'WORKING'"
          class="whatsapp-feedback"
          role="status"
        >
          {{ qrMessage }}
        </p>
        <div class="whatsapp-actions">
          <button
            v-if="whatsappState === 'disconnected' || whatsappState === 'failed'"
            class="btn"
            type="button"
            :disabled="busy"
            :aria-busy="busy"
            @click="connectWhatsapp"
          >
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Link2 v-else :size="17" />
            {{
              busy
                ? 'Conectando…'
                : whatsappState === 'failed'
                  ? 'Tentar novamente'
                  : 'Conectar WhatsApp'
            }}
          </button>
          <button
            v-if="whatsappState === 'connected' || whatsappState === 'pending'"
            class="btn btn-danger"
            type="button"
            :disabled="busy"
            :aria-busy="busy"
            @click="disconnectWhatsapp"
          >
            <LoaderCircle v-if="busy" :size="17" class="spin" />
            <Unplug v-else :size="17" />
            {{ busy ? 'Desconectando…' : 'Desconectar' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

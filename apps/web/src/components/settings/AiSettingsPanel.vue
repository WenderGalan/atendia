<script setup lang="ts">
import { RefreshCw, Sparkles, FlaskConical, LoaderCircle } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
const {
  improvingFooter,
  footerImprovementError,
  testingOpenrouter,
  busy,
  settings,
  testOpenrouter,
  improveFooter,
} = useAppContext();
</script>

<template>
  <div v-if="settings" class="panel settings-card settings-ai">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Sparkles :size="20" />
      Inteligência artificial
    </h2>
    <div class="server-config" :class="settings.aiConfigured ? 'ready' : 'missing'">
      <div class="server-config-copy">
        <b>
          {{
            settings.aiConfigured
              ? 'OpenRouter configurado no servidor'
              : 'OpenRouter ainda não configurado'
          }}
        </b>
        <p class="help-text">
          A chave e os modelos de texto, imagem e transcrição ficam no arquivo .env do servidor.
        </p>
        <p v-if="!settings.audioConfigured" class="help-text">
          Transcrição de áudio indisponível até definir o modelo no servidor.
        </p>
        <p v-if="!settings.imageConfigured" class="help-text">
          Leitura de imagens indisponível até definir OPENROUTER_IMAGE_MODEL no servidor.
        </p>
      </div>
      <button
        v-if="settings.aiConfigured"
        class="btn btn-soft server-config-action"
        :disabled="testingOpenrouter || busy"
        :aria-busy="testingOpenrouter"
        @click="testOpenrouter"
      >
        <LoaderCircle v-if="testingOpenrouter" :size="17" class="spin" />
        <FlaskConical v-else :size="17" />
        {{ testingOpenrouter ? 'Testando…' : 'Testar configuração' }}
      </button>
    </div>
    <div class="ai-settings-grid">
      <div>
        <label class="label">Mensagens anteriores (1–30)</label>
        <input
          class="field"
          type="number"
          min="1"
          max="30"
          v-model.number="settings.historyLimit"
        />
        <p class="help-text">Contexto recente enviado à IA, além das mensagens novas.</p>
      </div>
      <div>
        <label class="label">Espera (0–30 s)</label>
        <input
          class="field"
          type="number"
          min="0"
          max="30"
          v-model.number="settings.responseDelaySeconds"
        />
        <p class="help-text">A cada nova mensagem, a contagem recomeça para juntar o lote.</p>
      </div>
      <div>
        <label class="label">Temperatura (0–1)</label>
        <input
          class="field"
          type="number"
          min="0"
          max="1"
          step="0.1"
          v-model.number="settings.temperature"
        />
        <p class="help-text">Valores menores deixam as respostas mais consistentes.</p>
      </div>
      <div>
        <label class="label">Esforço de raciocínio</label>
        <select class="field" v-model="settings.reasoningEffort">
          <option value="">Padrão do modelo</option>
          <option value="low">Baixo</option>
          <option value="medium">Médio</option>
          <option value="high">Alto</option>
        </select>
        <p class="help-text">Use somente se o modelo configurado oferecer essa opção.</p>
      </div>
    </div>
    <div class="ai-settings-row">
      <div>
        <div class="message-label-row footer-label-row">
          <label class="label" for="automaticReplyFooter">Rodapé das mensagens automáticas</label>
          <button
            class="generate-message-button"
            type="button"
            aria-label="Melhorar rodapé com IA"
            title="Melhorar com IA"
            :disabled="improvingFooter || busy"
            @click="improveFooter"
          >
            <RefreshCw v-if="improvingFooter" :size="16" class="spin" />
            <Sparkles v-else :size="16" />
          </button>
        </div>
        <textarea
          id="automaticReplyFooter"
          class="field"
          rows="3"
          v-model="settings.automaticReplyFooter"
          maxlength="500"
          placeholder="Digite o texto do rodapé"
        ></textarea>
        <p class="help-text">
          A IA usa o texto acima e as Instruções adicionais para sugerir um rodapé. Revise e salve.
          O rodapé aparece nas respostas da IA e nos avisos automáticos de encaminhamento e
          inatividade.
        </p>
        <p v-if="footerImprovementError" class="message-generation-error" role="alert">
          {{ footerImprovementError }}
        </p>
      </div>
      <div>
        <label class="label">Quando não houver resposta confiável</label>
        <select class="field" v-model="settings.noAnswerAction">
          <option value="CLARIFY_THEN_HANDOFF">Esclarecer uma vez e encaminhar</option>
          <option value="HANDOFF">Encaminhar imediatamente</option>
        </select>
        <p class="help-text">
          Define como a IA age quando não encontra informação suficiente na base.
        </p>
      </div>
    </div>
    <div class="ai-instructions">
      <label class="label" for="additionalInstructions">Instruções adicionais</label>
      <textarea
        id="additionalInstructions"
        class="field"
        rows="12"
        v-model="settings.additionalInstructions"
      ></textarea>
      <p class="help-text">
        Oriente o tom e o contexto da loja. Ao salvar, este texto também atualiza um tópico
        automático na base de conhecimento; inclua apenas informações que podem ser usadas nas
        respostas aos clientes.
      </p>
    </div>
  </div>
</template>

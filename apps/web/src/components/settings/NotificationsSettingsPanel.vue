<script setup lang="ts">
import { Bell, BookOpen, CreditCard, Hand, Package, Truck } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import DeliveryNotificationSettings from '@/components/settings/DeliveryNotificationSettings.vue';

const { settings } = useAppContext();
</script>

<template>
  <div v-if="settings" class="panel settings-card settings-notifications">
    <h2 class="font-extrabold text-lg flex gap-2 items-center">
      <Bell :size="20" />
      Notificações
    </h2>
    <p class="help-text notification-settings-intro">
      Defina quando a equipe e os clientes recebem avisos. Para ativar ou desativar o push neste
      dispositivo, use a central de notificações no sino do topo.
    </p>

    <section class="notification-settings-group" aria-labelledby="notifications-human-title">
      <header class="notification-settings-heading">
        <span class="notification-settings-icon" aria-hidden="true">
          <Hand :size="18" />
        </span>
        <div>
          <h3 id="notifications-human-title">Atendimento humano</h3>
          <p>Encaminhamentos e espera por atendimento.</p>
        </div>
      </header>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.handoffNotifyEnabled" />
        <span>
          <b>Aviso de encaminhamento para atendente</b>
          <small>
            Quando a conversa é encaminhada para atendimento humano, avisamos a equipe na central e
            no push. Pedidos e entregas continuam com avisos próprios.
          </small>
        </span>
      </label>
      <div
        class="notification-timing-settings"
        :class="{ 'is-off': !settings.waitingAlertEnabled }"
        aria-labelledby="notifications-waiting-alert-title"
      >
        <label class="settings-toggle">
          <input type="checkbox" v-model="settings.waitingAlertEnabled" />
          <span>
            <b id="notifications-waiting-alert-title">Aviso de cliente em espera longa</b>
            <small>
              Quando um cliente esperar por um atendente ou por resposta da equipe além do tempo
              definido, avisamos no app e nos dispositivos com notificações ativadas.
            </small>
          </span>
        </label>
        <div v-if="settings.waitingAlertEnabled">
          <label class="label" for="waiting-alert-minutes">Tempo de espera (minutos)</label>
          <input
            id="waiting-alert-minutes"
            class="field"
            type="number"
            min="1"
            max="1440"
            step="1"
            v-model.number="settings.waitingAlertMinutes"
          />
          <p class="help-text">
            De 1 a 1440 minutos. O aviso é enviado uma vez por espera; novas mensagens do cliente
            não reiniciam a contagem e uma resposta humana encerra a espera atual.
          </p>
        </div>
      </div>
    </section>

    <section class="notification-settings-group" aria-labelledby="notifications-orders-title">
      <header class="notification-settings-heading">
        <span class="notification-settings-icon" aria-hidden="true">
          <Package :size="18" />
        </span>
        <div>
          <h3 id="notifications-orders-title">Pedidos</h3>
          <p>Avisos de novos pedidos e de pedidos com horário marcado.</p>
        </div>
      </header>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.orderNotifyEnabled" />
        <span>
          <b>Novo pedido aguardando confirmação</b>
          <small>
            Quando a IA registra um pedido e o encaminha para revisão, avisamos a equipe na central
            e no push.
          </small>
        </span>
      </label>
      <div
        class="notification-timing-settings"
        :class="{ 'is-off': !settings.orderScheduledNotifyEnabled }"
        aria-labelledby="notifications-order-scheduled-title"
      >
        <label class="settings-toggle">
          <input type="checkbox" v-model="settings.orderScheduledNotifyEnabled" />
          <span>
            <b id="notifications-order-scheduled-title">Pedido programado se aproximando</b>
            <small>
              Quando um pedido tem dia e horário marcados, avisamos a equipe na central e no push
              antes do horário.
            </small>
          </span>
        </label>
        <div v-if="settings.orderScheduledNotifyEnabled">
          <label class="label" for="order-scheduled-notify-minutes">Avisar (minutos antes)</label>
          <input
            id="order-scheduled-notify-minutes"
            class="field"
            type="number"
            min="1"
            max="1440"
            step="1"
            v-model.number="settings.orderScheduledNotifyMinutes"
          />
          <p class="help-text">
            De 1 a 1440 minutos. Vale para pedidos aguardando confirmação ou confirmados, com um
            aviso por horário programado; cancelados, concluídos e de simulação não avisam.
          </p>
        </div>
      </div>
    </section>

    <section class="notification-settings-group" aria-labelledby="notifications-knowledge-title">
      <header class="notification-settings-heading">
        <span class="notification-settings-icon" aria-hidden="true">
          <BookOpen :size="18" />
        </span>
        <div>
          <h3 id="notifications-knowledge-title">Conhecimento</h3>
          <p>Avisos sobre a análise de conversas que sugere tópicos.</p>
        </div>
      </header>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.knowledgeCompletedNotifyEnabled" />
        <span>
          <b>Análise de conversas concluída</b>
          <small>
            Quando a análise termina, avisamos na central e no push. Sem sugestões, avisamos que
            nada foi encontrado.
          </small>
        </span>
      </label>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.knowledgeFailedNotifyEnabled" />
        <span>
          <b>Falha na análise de conversas</b>
          <small>
            Quando a análise não é concluída, avisamos para a equipe abrir o Conhecimento e tentar
            novamente.
          </small>
        </span>
      </label>
    </section>

    <section class="notification-settings-group" aria-labelledby="notifications-delivery-title">
      <header class="notification-settings-heading">
        <span class="notification-settings-icon" aria-hidden="true">
          <Truck :size="18" />
        </span>
        <div>
          <h3 id="notifications-delivery-title">Entrega</h3>
          <p>Avisos para a equipe e mensagens automáticas ao cliente em cada etapa.</p>
        </div>
      </header>
      <DeliveryNotificationSettings />
    </section>

    <section class="notification-settings-group" aria-labelledby="notifications-payments-title">
      <header class="notification-settings-heading">
        <span class="notification-settings-icon" aria-hidden="true">
          <CreditCard :size="18" />
        </span>
        <div>
          <h3 id="notifications-payments-title">Pagamentos</h3>
          <p>Avisos de pagamentos aprovados, em revisão, estornados ou contestados.</p>
        </div>
      </header>
      <label class="settings-toggle">
        <input type="checkbox" v-model="settings.paymentNotifyEnabled" />
        <span>
          <b>Atualizações de pagamento do Mercado Pago</b>
          <small>
            Quando um pedido é pago ou precisa de atenção, avisamos a equipe na central e no push.
          </small>
        </span>
      </label>
    </section>
  </div>
</template>

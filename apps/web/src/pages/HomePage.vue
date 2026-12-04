<script setup lang="ts">
import { computed, type Component } from 'vue';
import {
  BookOpen,
  ChartNoAxesCombined,
  ClipboardList,
  LoaderCircle,
  MessageCircle,
  Package,
  RefreshCw,
  Settings2,
  Truck,
} from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import AttentionCard from '@/components/home/AttentionCard.vue';
import QueueSection from '@/components/home/QueueSection.vue';
import OrderQueueRow from '@/components/home/OrderQueueRow.vue';
import DeliveryQueueRow from '@/components/home/DeliveryQueueRow.vue';
import type { HomeDeliveryPreview, HomeOrderPreview } from '@/types/analytics';

const {
  homeOverview,
  homeLoading,
  homeError,
  navOrdersEnabled,
  navDeliveryEnabled,
  loadHomeOverview,
  setPage,
  openWaitingConversations,
  openOrdersToReview,
  openOrders,
  openDeliveries,
  openOrderSearch,
  openDeliverySearch,
} = useAppContext();

const ordersOverview = computed(() => homeOverview.value?.orders || null);
const deliveriesOverview = computed(() => homeOverview.value?.deliveries || null);
const showOrders = computed(() =>
  homeOverview.value ? !!ordersOverview.value : navOrdersEnabled.value,
);
const showDeliveries = computed(() =>
  homeOverview.value ? !!deliveriesOverview.value : navDeliveryEnabled.value,
);
const waiting = computed(() => homeOverview.value?.conversations.waiting || 0);
const attentionCount = computed(
  () => 1 + (showOrders.value ? 1 : 0) + (showDeliveries.value ? 1 : 0),
);
const loadingFallback = computed(() => !homeOverview.value && !homeError.value);

type QuickLink = {
  key: string;
  label: string;
  hint: string;
  icon: Component;
  action: () => void;
};

const quickLinks = computed<QuickLink[]>(() => {
  const links: QuickLink[] = [
    {
      key: 'inbox',
      label: 'Conversas',
      hint: 'Responder atendimentos',
      icon: MessageCircle,
      action: () => setPage('inbox'),
    },
  ];
  if (showOrders.value)
    links.push({
      key: 'orders',
      label: 'Pedidos',
      hint: 'Revisar e confirmar',
      icon: Package,
      action: openOrders,
    });
  if (showDeliveries.value)
    links.push({
      key: 'deliveries',
      label: 'Entregas',
      hint: 'Acompanhar cotações',
      icon: Truck,
      action: openDeliveries,
    });
  links.push(
    {
      key: 'knowledge',
      label: 'Conhecimento',
      hint: 'Revisar respostas',
      icon: BookOpen,
      action: () => setPage('knowledge'),
    },
    {
      key: 'results',
      label: 'Resultados',
      hint: 'Ver indicadores',
      icon: ChartNoAxesCombined,
      action: () => setPage('results'),
    },
    {
      key: 'settings',
      label: 'Configurações',
      hint: 'Ajustar o Atendia',
      icon: Settings2,
      action: () => setPage('settings'),
    },
  );
  return links;
});

function openOrder(order: HomeOrderPreview) {
  openOrderSearch(order.number || order._id);
}

function openDelivery(delivery: HomeDeliveryPreview) {
  const term = delivery.number || delivery.id;
  if (delivery.kind === 'order') openOrderSearch(term);
  else openDeliverySearch(term);
}
</script>

<template>
  <section class="home-page" aria-label="Início">
    <div class="home-wrap">
      <div v-if="homeError" class="home-error" role="alert">
        <span>{{ homeError }}</span>
        <button class="text-action" type="button" @click="loadHomeOverview()">
          Tentar novamente
        </button>
      </div>

      <template v-if="homeOverview || loadingFallback">
        <section class="home-now" aria-labelledby="home-now-title">
          <div class="home-now-head">
            <div class="home-now-copy">
              <h2 id="home-now-title">Agora</h2>
              <p>O que precisa da sua atenção neste momento.</p>
            </div>
            <button
              class="home-refresh"
              type="button"
              :disabled="homeLoading"
              :aria-busy="homeLoading"
              aria-label="Atualizar resumo"
              @click="loadHomeOverview()"
            >
              <LoaderCircle v-if="homeLoading" :size="17" class="spin" aria-hidden="true" />
              <RefreshCw v-else :size="17" aria-hidden="true" />
              <span>{{ homeLoading ? 'Atualizando…' : 'Atualizar' }}</span>
            </button>
          </div>
          <div
            class="home-attention"
            :class="{
              'is-pair': attentionCount === 2,
              'is-single': attentionCount === 1,
            }"
          >
            <AttentionCard
              label="Conversas aguardando"
              hint="Atendimento humano"
              tone="waiting"
              :value="waiting"
              :icon="MessageCircle"
              :loading="loadingFallback"
              @open="openWaitingConversations"
            />
            <AttentionCard
              v-if="showOrders"
              label="Pedidos para confirmar"
              hint="Revisão da equipe"
              tone="review"
              :value="ordersOverview?.awaitingReview || 0"
              :icon="ClipboardList"
              :loading="loadingFallback"
              @open="openOrdersToReview"
            />
            <AttentionCard
              v-if="showDeliveries"
              label="Entregas em andamento"
              hint="Acompanhamento"
              tone="delivery"
              :value="deliveriesOverview?.active || 0"
              :icon="Truck"
              :loading="loadingFallback"
              @open="openDeliveries"
            />
          </div>
        </section>

        <div v-if="showOrders" class="home-grid">
          <QueueSection
            title="Pedidos para confirmar"
            :count="ordersOverview?.awaitingReview || 0"
            action-label="Ver todos"
            empty-title="Nenhum pedido aguardando confirmação."
            empty-hint="Quando a IA registrar um pedido, ele aparece aqui para revisão."
            empty-action-label="Abrir Pedidos"
            :empty-action-icon="Package"
            :loading="loadingFallback"
            :has-items="!!ordersOverview?.toReview.length"
            @action="openOrdersToReview"
            @empty-action="openOrdersToReview"
          >
            <OrderQueueRow
              v-for="order in ordersOverview?.toReview || []"
              :key="order._id"
              :order="order"
              mode="review"
              @open="openOrder(order)"
            />
          </QueueSection>

          <QueueSection
            title="Próximos pedidos"
            note="Confirmados aguardando entrega ou retirada."
            :count="ordersOverview?.confirmed || 0"
            action-label="Ver todos"
            empty-title="Nenhum pedido confirmado agora."
            empty-hint="Pedidos confirmados aparecem aqui até a entrega ou retirada."
            empty-action-label="Abrir Pedidos"
            :empty-action-icon="Package"
            :loading="loadingFallback"
            :has-items="!!ordersOverview?.toDispatch.length"
            @action="openOrders"
            @empty-action="openOrders"
          >
            <OrderQueueRow
              v-for="order in ordersOverview?.toDispatch || []"
              :key="order._id"
              :order="order"
              mode="dispatch"
              @open="openOrder(order)"
            />
          </QueueSection>
        </div>

        <QueueSection
          v-if="showDeliveries"
          title="Entregas pendentes"
          :count="deliveriesOverview?.active || 0"
          action-label="Ver todas"
          empty-title="Nenhuma entrega em andamento."
          empty-hint="Entregas solicitadas aparecem aqui até a conclusão."
          empty-action-label="Abrir Entregas"
          :empty-action-icon="Truck"
          :loading="loadingFallback"
          :has-items="!!deliveriesOverview?.pending.length"
          @action="openDeliveries"
          @empty-action="openDeliveries"
        >
          <DeliveryQueueRow
            v-for="delivery in deliveriesOverview?.pending || []"
            :key="delivery.key"
            :delivery="delivery"
            @open="openDelivery(delivery)"
          />
        </QueueSection>
      </template>

      <section class="home-quick" aria-labelledby="home-quick-title">
        <div class="home-quick-head">
          <h2 id="home-quick-title">Acessos rápidos</h2>
          <p>Vá direto para a área de trabalho.</p>
        </div>
        <div class="home-quick-grid">
          <button
            v-for="link in quickLinks"
            :key="link.key"
            type="button"
            class="home-quick-link"
            @click="link.action()"
          >
            <span class="home-quick-icon" aria-hidden="true">
              <component :is="link.icon" :size="19" />
            </span>
            <span class="home-quick-copy">
              <strong>{{ link.label }}</strong>
              <small>{{ link.hint }}</small>
            </span>
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

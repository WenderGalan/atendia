<script setup lang="ts">
import { computed } from 'vue';
import { BookOpen, LoaderCircle, RefreshCw } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';
import ResultsSection from '@/components/results/ResultsSection.vue';
import StatLedger from '@/components/results/StatLedger.vue';
import ActivityChart from '@/components/results/ActivityChart.vue';
import BarChart from '@/components/results/BarChart.vue';
import type { ResultsPeriod } from '@/types/analytics';

const {
  results,
  resultsLoading,
  resultsError,
  resultsPeriod,
  loadResults,
  setResultsPeriod,
  setPage,
} = useAppContext();

const periods: { value: ResultsPeriod; label: string; days: number; aria: string }[] = [
  { value: 'today', label: 'Hoje', days: 1, aria: 'Hoje' },
  { value: '7d', label: '7 dias', days: 7, aria: 'Últimos 7 dias' },
  { value: '30d', label: '30 dias', days: 30, aria: 'Últimos 30 dias' },
  { value: 'all', label: 'Tudo', days: 0, aria: 'Todo o período' },
];

const monthNames = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const localDayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

const monthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const dayChartLabel = (key: string) => {
  const [, month, day] = key.split('-');
  return `${day}/${month}`;
};

const monthChartLabel = (key: string) => {
  const [year, month] = key.split('-').map(Number);
  return `${monthNames[month - 1]}/${String(year).slice(2)}`;
};

const bucket = computed<'day' | 'month'>(() => (resultsPeriod.value === 'all' ? 'month' : 'day'));
const bucketWord = computed(() => (bucket.value === 'month' ? 'mês' : 'dia'));
const periodAria = computed(
  () => periods.find((item) => item.value === resultsPeriod.value)?.aria || '',
);
const showSkeleton = computed(() => !results.value && !resultsError.value);

const orders = computed(() => results.value?.orders || null);
const deliveries = computed(() => results.value?.deliveries || null);
const knowledge = computed(
  () => results.value?.knowledge || { topics: 0, topicsEnabled: 0, categories: 0 },
);

const chartKeys = computed<string[]>(() => {
  if (resultsPeriod.value !== 'all') {
    const days = periods.find((item) => item.value === resultsPeriod.value)?.days || 7;
    const now = new Date();
    return Array.from({ length: days }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index));
      return localDayKey(date);
    });
  }
  const keys = new Set<string>();
  for (const row of results.value?.daily || []) keys.add(row.date);
  for (const row of results.value?.orders?.daily || []) keys.add(row.date);
  for (const row of results.value?.deliveries?.daily || []) keys.add(row.date);
  const valid = [...keys].filter((key) => /^\d{4}-\d{2}$/.test(key)).sort();
  if (!valid.length) return [];
  const [year, month] = valid[0].split('-').map(Number);
  const now = new Date();
  const range: string[] = [];
  for (let date = new Date(year, month - 1, 1); date <= now; date.setMonth(date.getMonth() + 1))
    range.push(monthKey(date));
  return range;
});

const chartLabels = computed(() =>
  chartKeys.value.map((key) =>
    bucket.value === 'month' ? monthChartLabel(key) : dayChartLabel(key),
  ),
);

const attendanceMap = computed(
  () => new Map((results.value?.daily || []).map((row) => [row.date, row])),
);
const ordersMap = computed(
  () => new Map((results.value?.orders?.daily || []).map((row) => [row.date, row])),
);
const deliveriesMap = computed(
  () => new Map((results.value?.deliveries?.daily || []).map((row) => [row.date, row])),
);

const attendanceSeries = computed(() => ({
  ai: chartKeys.value.map((key) => attendanceMap.value.get(key)?.ai || 0),
  handoff: chartKeys.value.map((key) => attendanceMap.value.get(key)?.handoff || 0),
  takeover: chartKeys.value.map((key) => attendanceMap.value.get(key)?.takeover || 0),
}));

const ordersBars = computed(() => [
  {
    label: 'Recebidos',
    color: 'teal' as const,
    data: chartKeys.value.map((key) => ordersMap.value.get(key)?.received || 0),
  },
  {
    label: 'Concluídos',
    color: 'amber' as const,
    data: chartKeys.value.map((key) => ordersMap.value.get(key)?.completed || 0),
  },
]);

const deliveriesBars = computed(() => [
  {
    label: 'Concluídas',
    color: 'teal' as const,
    data: chartKeys.value.map((key) => deliveriesMap.value.get(key)?.completed || 0),
  },
]);

const hasAttendance = computed(
  () =>
    !!results.value &&
    (results.value.totals.activity > 0 ||
      results.value.daily.some((row) => row.ai || row.handoff || row.takeover)),
);
const hasOrdersPeriod = computed(
  () => !!orders.value && orders.value.received + orders.value.completed > 0,
);
const hasDeliveriesPeriod = computed(() => !!deliveries.value && deliveries.value.completed > 0);

const attendanceItems = computed(() => [
  {
    label: 'Atendimentos com atividade',
    value: results.value?.totals.activity || 0,
    hint: 'Conversas movimentadas no período',
  },
  {
    label: 'IA respondeu',
    value: results.value?.totals.ai || 0,
    hint: 'Atendimentos com resposta da IA',
    tone: 'teal' as const,
  },
  {
    label: 'Atendimento humano',
    value: results.value?.totals.human || 0,
    hint: 'Encaminhados ou assumidos',
    tone: 'amber' as const,
  },
]);

const ordersItems = computed(() => [
  {
    label: 'Recebidos no período',
    value: orders.value?.received || 0,
    hint: 'Novos pedidos registrados',
  },
  {
    label: 'Concluídos no período',
    value: orders.value?.completed || 0,
    hint: 'Finalizados',
    tone: 'teal' as const,
  },
  {
    label: 'Cancelados no período',
    value: orders.value?.canceled || 0,
    hint: 'Com motivo registrado',
    tone: 'red' as const,
  },
  {
    label: 'Aguardando confirmação',
    value: orders.value?.awaitingReview || 0,
    hint: 'Total atual',
    tone: 'amber' as const,
    snapshot: true,
  },
  {
    label: 'Confirmados',
    value: orders.value?.confirmed || 0,
    hint: 'Aguardando entrega ou retirada',
    tone: 'blue' as const,
    snapshot: true,
  },
]);

const deliveriesItems = computed(() => [
  {
    label: 'Concluídas no período',
    value: deliveries.value?.completed || 0,
    hint: 'Entregas de pedidos e avulsas',
    tone: 'teal' as const,
  },
  {
    label: 'Canceladas no período',
    value: deliveries.value?.canceled || 0,
    hint: 'Pedidos e avulsas',
    tone: 'red' as const,
  },
  {
    label: 'Em andamento',
    value: deliveries.value?.active || 0,
    hint: 'Total atual',
    tone: 'blue' as const,
    snapshot: true,
  },
]);

const knowledgeItems = computed(() => [
  {
    label: 'Tópicos ativos',
    value: knowledge.value.topicsEnabled,
    hint: 'Disponíveis para a IA',
    tone: 'teal' as const,
  },
  {
    label: 'Tópicos cadastrados',
    value: knowledge.value.topics,
    hint: 'Inclui desativados',
  },
  {
    label: 'Categorias',
    value: knowledge.value.categories,
    hint: 'Organização da base',
  },
]);
</script>

<template>
  <section class="results-page" aria-label="Resultados">
    <div class="results-wrap">
      <div class="results-toolbar">
        <div class="results-periods" role="group" aria-label="Período dos resultados">
          <button
            v-for="item in periods"
            :key="item.value"
            type="button"
            :class="{ selected: resultsPeriod === item.value }"
            :aria-pressed="resultsPeriod === item.value"
            :disabled="resultsLoading"
            @click="setResultsPeriod(item.value)"
          >
            {{ item.label }}
          </button>
        </div>
        <button
          class="results-refresh"
          type="button"
          :disabled="resultsLoading"
          :aria-busy="resultsLoading"
          aria-label="Atualizar indicadores"
          @click="loadResults()"
        >
          <LoaderCircle v-if="resultsLoading" :size="17" class="spin" aria-hidden="true" />
          <RefreshCw v-else :size="17" aria-hidden="true" />
          <span>Atualizar</span>
        </button>
      </div>

      <div v-if="resultsError" class="results-error" role="alert">
        <span>{{ resultsError }}</span>
        <button type="button" class="text-action" @click="loadResults()">Tentar novamente</button>
      </div>

      <div
        v-if="showSkeleton"
        class="results-skeleton"
        role="status"
        aria-label="Carregando resultados"
      >
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
      </div>

      <template v-else-if="results">
        <ResultsSection
          title="Atendimento"
          note="Atendimentos distintos no período. Um atendimento pode aparecer em mais de uma série."
        >
          <div class="results-attendance">
            <StatLedger :items="attendanceItems" />
            <div class="results-chart-card">
              <div class="results-chart-head">
                <h3>Atividade por {{ bucketWord }}</h3>
                <div class="results-legend" aria-hidden="true">
                  <span class="is-ai">IA</span>
                  <span class="is-handoff">Encaminhados</span>
                  <span class="is-takeover">Assumidos</span>
                </div>
              </div>
              <ActivityChart
                v-if="hasAttendance && chartLabels.length"
                :labels="chartLabels"
                :series="attendanceSeries"
                :summary="`Atividade da IA, encaminhamentos e atendimentos assumidos por ${bucketWord} em ${periodAria}`"
              />
              <p v-else class="results-empty-inline">Sem atendimentos no período.</p>
            </div>
          </div>
        </ResultsSection>

        <ResultsSection
          v-if="orders"
          title="Pedidos"
          note="Recebidos, concluídos e cancelados seguem o período. Aguardando e confirmados mostram o total atual."
        >
          <div class="results-grid">
            <StatLedger :items="ordersItems" />
            <div class="results-chart-card">
              <div class="results-chart-head">
                <h3>Pedidos por {{ bucketWord }}</h3>
                <div class="results-legend" aria-hidden="true">
                  <span class="is-ai">Recebidos</span>
                  <span class="is-handoff">Concluídos</span>
                </div>
              </div>
              <BarChart
                v-if="hasOrdersPeriod && chartLabels.length"
                :labels="chartLabels"
                :datasets="ordersBars"
                :summary="`Pedidos recebidos e concluídos por ${bucketWord} em ${periodAria}`"
              />
              <p v-else class="results-empty-inline">
                Sem pedidos recebidos ou concluídos no período.
              </p>
            </div>
          </div>
        </ResultsSection>

        <ResultsSection
          v-if="deliveries"
          title="Entregas"
          note="Concluídas e canceladas seguem o período. Em andamento mostra o total atual."
        >
          <div class="results-grid">
            <StatLedger :items="deliveriesItems" />
            <div class="results-chart-card">
              <div class="results-chart-head">
                <h3>Entregas concluídas por {{ bucketWord }}</h3>
                <div class="results-legend" aria-hidden="true">
                  <span class="is-ai">Concluídas</span>
                </div>
              </div>
              <BarChart
                v-if="hasDeliveriesPeriod && chartLabels.length"
                :labels="chartLabels"
                :datasets="deliveriesBars"
                :summary="`Entregas concluídas por ${bucketWord} em ${periodAria}`"
              />
              <p v-else class="results-empty-inline">Sem entregas concluídas no período.</p>
            </div>
          </div>
        </ResultsSection>

        <ResultsSection
          title="Base de conhecimento"
          note="Quantidade atual de informações usadas pela IA."
        >
          <div v-if="knowledge.topics" class="results-grid">
            <StatLedger :items="knowledgeItems" />
            <div class="results-knowledge">
              <p>
                A base orienta as respostas automáticas. Revise os tópicos para manter o atendimento
                atualizado.
              </p>
              <button type="button" class="btn btn-soft" @click="setPage('knowledge')">
                <BookOpen :size="17" aria-hidden="true" />
                Abrir conhecimento
              </button>
            </div>
          </div>
          <div v-else class="results-empty-block">
            <p class="results-empty-title">Nenhum tópico cadastrado ainda.</p>
            <p class="results-empty-hint">
              Cadastre as informações verificadas que a IA pode usar nas respostas.
            </p>
            <button type="button" class="btn btn-soft" @click="setPage('knowledge')">
              <BookOpen :size="17" aria-hidden="true" />
              Abrir conhecimento
            </button>
          </div>
        </ResultsSection>
      </template>
    </div>
  </section>
</template>

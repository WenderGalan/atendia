<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { ArrowUpRight, BookOpen, MessageCircle, RefreshCw, Settings2 } from 'lucide-vue-next';

type Period = 'today' | '7d' | '30d' | 'all';
type Daily = { date: string; activity: number; ai: number; handoff: number; takeover: number };
type Dashboard = { totals: { activity: number; ai: number; human: number }; daily: Daily[] };
const emit = defineEmits<{ navigate: [page: 'inbox' | 'knowledge' | 'settings'] }>();
const period = ref<Period>('7d'),
  data = ref<Dashboard | null>(null),
  loading = ref(false),
  error = ref(''),
  updatedAt = ref<Date | null>(null);
const periods: { value: Period; label: string; days: number }[] = [
  { value: 'today', label: 'Hoje', days: 1 },
  { value: '7d', label: '7 dias', days: 7 },
  { value: '30d', label: '30 dias', days: 30 },
  { value: 'all', label: 'Todo o período', days: 0 },
];
const dayCount = computed(() => periods.find((item) => item.value === period.value)?.days ?? 7);
const localKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);
const days = computed(() => {
  const now = new Date(),
    entries: Daily[] = [];
  const lookup = new Map((data.value?.daily || []).map((day) => [day.date, day]));
  if (period.value === 'all') {
    const first = data.value?.daily[0]?.date;
    if (!first) return entries;
    const [year, month] = first.split('-').map(Number);
    for (let date = new Date(year, month - 1, 1); date <= now; date.setMonth(date.getMonth() + 1)) {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      entries.push(lookup.get(key) || { date: key, activity: 0, ai: 0, handoff: 0, takeover: 0 });
    }
    return entries;
  }
  for (let offset = dayCount.value - 1; offset >= 0; offset--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = localKey(date);
    entries.push(lookup.get(key) || { date: key, activity: 0, ai: 0, handoff: 0, takeover: 0 });
  }
  return entries;
});
const maxValue = computed(() =>
  Math.max(1, ...days.value.flatMap((day) => [day.ai, day.handoff, day.takeover])),
);
const shortDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return day
    ? dateLabel(new Date(year, month - 1, day))
    : new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' }).format(
        new Date(year, month - 1, 1),
      );
};
const fullDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(
    'pt-BR',
    day ? { dateStyle: 'long' } : { month: 'long', year: 'numeric' },
  ).format(new Date(year, month - 1, day || 1));
};
let requestId = 0;
async function refresh() {
  const current = ++requestId;
  loading.value = true;
  error.value = '';
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayCount.value + 1);
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const query = new URLSearchParams({
    to: to.toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });
  if (period.value === 'all') query.set('all', 'true');
  else query.set('from', from.toISOString());
  try {
    const response = await fetch(`/api/dashboard?${query}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || 'Não foi possível carregar os indicadores.');
    }
    const result = (await response.json()) as Dashboard;
    if (current !== requestId) return;
    data.value = result;
    updatedAt.value = new Date();
  } catch (cause) {
    if (current === requestId)
      error.value =
        cause instanceof Error ? cause.message : 'Não foi possível carregar os indicadores.';
  } finally {
    if (current === requestId) loading.value = false;
  }
}
watch(period, () => {
  data.value = null;
  updatedAt.value = null;
  void refresh();
});
onMounted(() => void refresh());
</script>

<template>
  <section class="dashboard-home" aria-labelledby="dashboard-title">
    <div class="dashboard-wrap">
      <header class="dashboard-heading">
        <div class="lg:hidden">
          <h1 id="dashboard-title">Início</h1>
          <p>Acompanhe os atendimentos e chegue rápido ao que precisa.</p>
        </div>
        <div class="dashboard-controls">
          <div class="dashboard-periods" role="group" aria-label="Período dos indicadores">
            <button
              v-for="item in periods"
              :key="item.value"
              type="button"
              :class="{ selected: period === item.value }"
              :aria-pressed="period === item.value"
              @click="period = item.value"
            >
              {{ item.label }}
            </button>
          </div>
          <button class="dashboard-refresh" type="button" :disabled="loading" @click="refresh">
            <RefreshCw :size="17" :class="{ spinning: loading }" />
            Atualizar
          </button>
        </div>
      </header>
      <p v-if="updatedAt" class="dashboard-updated">
        Atualizado às
        {{ updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }}
      </p>
      <div v-if="error" class="dashboard-error" role="alert">
        <span>{{ error }}</span>
        <button type="button" @click="refresh">Tentar novamente</button>
      </div>
      <div class="dashboard-stats" :aria-busy="loading">
        <article class="dashboard-stat dashboard-stat-main">
          <span>Atendimentos com atividade</span>
          <strong>{{ data?.totals.activity ?? '—' }}</strong>
          <p>Conversas movimentadas no período selecionado</p>
        </article>
        <article class="dashboard-stat dashboard-stat-ai">
          <span>IA respondeu</span>
          <strong>{{ data?.totals.ai ?? '—' }}</strong>
          <p>Atendimentos com resposta enviada pela IA</p>
        </article>
        <article class="dashboard-stat dashboard-stat-human">
          <span>Atendimento humano</span>
          <strong>{{ data?.totals.human ?? '—' }}</strong>
          <p>Encaminhados pela IA ou assumidos por uma pessoa</p>
        </article>
      </div>
      <section class="dashboard-trend" aria-labelledby="dashboard-trend-title">
        <div class="dashboard-section-heading">
          <div>
            <h2 id="dashboard-trend-title">Atividade por {{ period === 'all' ? 'mês' : 'dia' }}</h2>
            <p>
              Atendimentos distintos em cada {{ period === 'all' ? 'mês' : 'dia' }}. Um atendimento
              pode aparecer em mais de uma série.
            </p>
          </div>
          <div class="dashboard-legend">
            <span class="is-ai">IA</span>
            <span class="is-handoff">Encaminhados</span>
            <span class="is-takeover">Assumidos</span>
          </div>
        </div>
        <div v-if="data && !data.totals.activity" class="dashboard-empty">
          <strong>Sem atendimentos para mostrar.</strong>
          <p>Quando houver movimento nas conversas, o resumo aparecerá aqui.</p>
        </div>
        <div v-else class="dashboard-chart-scroll">
          <div
            class="dashboard-chart"
            :class="{ 'is-month': dayCount === 30 || period === 'all' }"
            :style="
              period === 'all'
                ? {
                    gridTemplateColumns: `repeat(${Math.max(days.length, 1)},minmax(18px,1fr))`,
                    minWidth: `${Math.max(430, days.length * 28)}px`,
                  }
                : undefined
            "
            role="img"
            :aria-label="
              period === 'all'
                ? 'Gráfico mensal de respostas da IA, encaminhamentos e atendimentos assumidos em todo o período'
                : `Gráfico diário de respostas da IA, encaminhamentos e atendimentos assumidos nos últimos ${dayCount} dias`
            "
          >
            <div
              v-for="(day, index) in days"
              :key="day.date"
              class="dashboard-chart-day"
              :title="`${fullDate(day.date)}: IA ${day.ai}, encaminhados ${day.handoff}, assumidos ${day.takeover}`"
            >
              <div class="dashboard-chart-bars">
                <span
                  class="is-ai"
                  :style="{ height: `${Math.max(day.ai ? 6 : 0, (day.ai / maxValue) * 100)}%` }"
                />
                <span
                  class="is-handoff"
                  :style="{
                    height: `${Math.max(day.handoff ? 6 : 0, (day.handoff / maxValue) * 100)}%`,
                  }"
                />
                <span
                  class="is-takeover"
                  :style="{
                    height: `${Math.max(day.takeover ? 6 : 0, (day.takeover / maxValue) * 100)}%`,
                  }"
                />
              </div>
              <small
                v-if="
                  period === 'all' ||
                  dayCount < 30 ||
                  index === 0 ||
                  index === days.length - 1 ||
                  index % 5 === 0
                "
              >
                {{ shortDate(day.date) }}
              </small>
            </div>
          </div>
        </div>
      </section>
      <section class="dashboard-shortcuts" aria-labelledby="dashboard-shortcuts-title">
        <div class="dashboard-section-heading">
          <div>
            <h2 id="dashboard-shortcuts-title">Acessos rápidos</h2>
            <p>Continue de onde precisa.</p>
          </div>
        </div>
        <div class="dashboard-link-grid">
          <button type="button" @click="emit('navigate', 'inbox')">
            <span class="dashboard-link-icon"><MessageCircle :size="21" /></span>
            <span>
              <strong>Conversas</strong>
              <small>Veja e responda atendimentos</small>
            </span>
            <ArrowUpRight :size="18" />
          </button>
          <button type="button" @click="emit('navigate', 'knowledge')">
            <span class="dashboard-link-icon"><BookOpen :size="21" /></span>
            <span>
              <strong>Conhecimento</strong>
              <small>Revise as respostas da IA</small>
            </span>
            <ArrowUpRight :size="18" />
          </button>
          <button type="button" @click="emit('navigate', 'settings')">
            <span class="dashboard-link-icon"><Settings2 :size="21" /></span>
            <span>
              <strong>Configurações</strong>
              <small>Ajuste o funcionamento do Atendia</small>
            </span>
            <ArrowUpRight :size="18" />
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

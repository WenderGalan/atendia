<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Chart, type ChartOptions } from 'chart.js';
import { useAppContext } from '@/composables/appContext';
import { chartFontFamily, chartPalette, prefersReducedMotion } from '@/utils/chart';

const props = defineProps<{
  labels: string[];
  series: { ai: number[]; handoff: number[]; takeover: number[] };
  summary: string;
}>();

const { resolvedTheme } = useAppContext();
const canvas = ref<HTMLCanvasElement | null>(null);
let chart: Chart<'line'> | null = null;

const rows = computed(() =>
  props.labels.map((label, index) => ({
    label,
    ai: props.series.ai[index] || 0,
    handoff: props.series.handoff[index] || 0,
    takeover: props.series.takeover[index] || 0,
  })),
);

function render() {
  if (!canvas.value) return;
  chart?.destroy();
  const palette = chartPalette(resolvedTheme.value === 'dark');
  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: prefersReducedMotion() ? false : { duration: 420 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: palette.tooltipBackground,
        titleColor: palette.tooltipText,
        bodyColor: palette.tooltipText,
        padding: 10,
        cornerRadius: 10,
        boxWidth: 8,
        boxHeight: 8,
        usePointStyle: true,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: palette.text,
          maxTicksLimit: 7,
          maxRotation: 0,
          autoSkip: true,
          font: { family: chartFontFamily, size: 10 },
        },
      },
      y: {
        beginAtZero: true,
        border: { display: false },
        grid: { color: palette.grid, drawTicks: false },
        ticks: {
          color: palette.text,
          precision: 0,
          maxTicksLimit: 5,
          font: { family: chartFontFamily, size: 10 },
        },
      },
    },
  };
  chart = new Chart<'line'>(canvas.value, {
    type: 'line',
    data: {
      labels: props.labels,
      datasets: [
        {
          label: 'IA',
          data: props.series.ai,
          borderColor: palette.teal,
          backgroundColor: palette.tealFill,
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: props.labels.length > 14 ? 0 : 2.5,
          pointHoverRadius: 4,
        },
        {
          label: 'Encaminhados',
          data: props.series.handoff,
          borderColor: palette.amber,
          backgroundColor: palette.amber,
          fill: false,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: props.labels.length > 14 ? 0 : 2.5,
          pointHoverRadius: 4,
        },
        {
          label: 'Assumidos',
          data: props.series.takeover,
          borderColor: palette.blue,
          backgroundColor: palette.blue,
          fill: false,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: props.labels.length > 14 ? 0 : 2.5,
          pointHoverRadius: 4,
        },
      ],
    },
    options,
  });
}

onMounted(render);
watch(
  () => [props.labels, props.series] as const,
  () => render(),
  { deep: true },
);
watch(resolvedTheme, () => render());
onBeforeUnmount(() => chart?.destroy());
</script>

<template>
  <div class="results-chart" role="img" :aria-label="summary">
    <canvas ref="canvas" aria-hidden="true"></canvas>
  </div>
  <table class="sr-only">
    <caption>
      {{ summary }}
    </caption>
    <thead>
      <tr>
        <th scope="col">Data</th>
        <th scope="col">IA</th>
        <th scope="col">Encaminhados</th>
        <th scope="col">Assumidos</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.label">
        <th scope="row">{{ row.label }}</th>
        <td>{{ row.ai }}</td>
        <td>{{ row.handoff }}</td>
        <td>{{ row.takeover }}</td>
      </tr>
    </tbody>
  </table>
</template>

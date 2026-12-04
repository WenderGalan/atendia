<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Chart, type ChartOptions } from 'chart.js';
import { useAppContext } from '@/composables/appContext';
import { chartFontFamily, chartPalette, prefersReducedMotion } from '@/utils/chart';

type BarDataset = {
  label: string;
  data: number[];
  color: 'teal' | 'amber' | 'blue' | 'red';
};

const props = defineProps<{
  labels: string[];
  datasets: BarDataset[];
  summary: string;
}>();

const { resolvedTheme } = useAppContext();
const canvas = ref<HTMLCanvasElement | null>(null);
let chart: Chart<'bar'> | null = null;

const rows = computed(() =>
  props.labels.map((label, index) => ({
    label,
    values: props.datasets.map((dataset) => dataset.data[index] || 0),
  })),
);

function render() {
  if (!canvas.value) return;
  chart?.destroy();
  const palette = chartPalette(resolvedTheme.value === 'dark');
  const options: ChartOptions<'bar'> = {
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
  chart = new Chart<'bar'>(canvas.value, {
    type: 'bar',
    data: {
      labels: props.labels,
      datasets: props.datasets.map((dataset) => ({
        label: dataset.label,
        data: dataset.data,
        backgroundColor: palette[dataset.color],
        borderRadius: 4,
        maxBarThickness: 18,
        categoryPercentage: 0.7,
        barPercentage: 0.8,
      })),
    },
    options,
  });
}

onMounted(render);
watch(
  () => [props.labels, props.datasets] as const,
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
        <th v-for="dataset in datasets" :key="dataset.label" scope="col">{{ dataset.label }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.label">
        <th scope="row">{{ row.label }}</th>
        <td v-for="(value, index) in row.values" :key="index">{{ value }}</td>
      </tr>
    </tbody>
  </table>
</template>

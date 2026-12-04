import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
);

export type ChartPalette = {
  text: string;
  grid: string;
  tooltipBackground: string;
  tooltipText: string;
  teal: string;
  amber: string;
  blue: string;
  red: string;
  tealFill: string;
};

export function chartPalette(dark: boolean): ChartPalette {
  return {
    text: dark ? '#9db3bd' : '#728b96',
    grid: dark ? 'rgba(255, 255, 255, 0.08)' : '#e5efee',
    tooltipBackground: dark ? '#17364b' : '#102b46',
    tooltipText: '#f4faf9',
    teal: '#0a9a83',
    amber: '#d69b42',
    blue: '#587cab',
    red: '#b74735',
    tealFill: dark ? 'rgba(10, 154, 131, 0.2)' : 'rgba(10, 154, 131, 0.12)',
  };
}

export const chartFontFamily = "'DM Sans', system-ui, sans-serif";

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

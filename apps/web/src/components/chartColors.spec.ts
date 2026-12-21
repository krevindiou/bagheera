import type { ScriptableContext } from 'chart.js';
import { defineComponent, h, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assignLabelColors,
  readChartPalette,
  useChartPalette,
  verticalFillGradient,
} from './chartColors';
import { useTheme } from '../composables/useTheme';

const root = document.documentElement;

function setTokens(tokens: Record<string, string>) {
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
}

afterEach(() => {
  root.removeAttribute('style');
  useTheme().setPreference('light');
});

describe('readChartPalette', () => {
  it('reads the series, grid and text colors from the tokens', () => {
    setTokens({
      '--chart-1': '#c2410c',
      '--chart-2': '#2563c9',
      '--chart-3': '#0e8a7a',
      '--border': '#e2ddd6',
      '--text-faint': '#6b645d',
      '--text': '#1c1917',
      '--success': '#6fd39a',
      '--text-muted': '#b3a99d',
      '--border-control': '#7d7368',
    });
    expect(readChartPalette()).toEqual({
      series: ['#c2410c', '#2563c9', '#0e8a7a'],
      grid: '#e2ddd6',
      text: '#6b645d',
      ink: '#1c1917',
      credit: '#6fd39a',
      muted: '#b3a99d',
      control: '#7d7368',
    });
  });

  it('falls back to the light values when the tokens are not loaded', () => {
    expect(readChartPalette().series).toEqual(['#c2410c', '#2563c9', '#0e8a7a']);
  });
});

describe('useChartPalette', () => {
  it('reads the tokens again when the theme changes', async () => {
    let palette!: ReturnType<typeof useChartPalette>;
    mount(
      defineComponent({
        setup() {
          palette = useChartPalette();
          return () => h('div');
        },
      }),
    );
    expect(palette.value.series[0]).toBe('#c2410c');
    setTokens({ '--chart-1': '#ea7036' });
    useTheme().setPreference('dark');
    await nextTick();
    expect(palette.value.series[0]).toBe('#ea7036');
  });
});

describe('assignLabelColors', () => {
  const series = ['#111111', '#222222', '#333333'] as const;

  it('deals the series in order, so the first three labels never share a color', () => {
    const colors = assignLabelColors(['Rent', 'Food', 'Leisure'], series);
    expect([...colors.values()]).toEqual(['#111111', '#222222', '#333333']);
  });

  it('gives a repeated label the color it already has', () => {
    const colors = assignLabelColors(['Leisure', 'Rent', 'Leisure'], series);
    expect(colors.size).toBe(2);
    expect(colors.get('Leisure')).toBe('#111111');
  });

  it('starts over past the third label', () => {
    const colors = assignLabelColors(['a', 'b', 'c', 'd'], series);
    expect(colors.get('d')).toBe('#111111');
  });
});

describe('verticalFillGradient', () => {
  function contextWith(chartArea: { top: number; bottom: number } | undefined) {
    const gradient = { addColorStop: vi.fn() };
    const createLinearGradient = vi.fn(() => gradient);
    const ctx = { chart: { chartArea, ctx: { createLinearGradient } } };
    return { ctx: ctx as unknown as ScriptableContext<'line'>, gradient, createLinearGradient };
  }

  it('falls back to a flat translucent fill before the chart is laid out', () => {
    const { ctx } = contextWith(undefined);
    expect(verticalFillGradient('#0f766e', ctx)).toBe('rgba(15, 118, 110, 0.18)');
  });

  it('passes a non-hex color through unchanged', () => {
    const { ctx } = contextWith(undefined);
    expect(verticalFillGradient('red', ctx)).toBe('red');
  });

  it('fades from the line color to transparent across the chart area', () => {
    const { ctx, gradient, createLinearGradient } = contextWith({ top: 10, bottom: 210 });
    expect(verticalFillGradient('#2b6cb0', ctx)).toBe(gradient);
    expect(createLinearGradient).toHaveBeenCalledWith(0, 10, 0, 210);
    expect(gradient.addColorStop.mock.calls).toEqual([
      [0, 'rgba(43, 108, 176, 0.28)'],
      [1, 'rgba(43, 108, 176, 0)'],
    ]);
  });
});

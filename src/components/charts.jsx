import React, { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);
Chart.defaults.font.family = '"Poppins", "Segoe UI", sans-serif';
Chart.defaults.color = '#5f7189';
if (typeof window !== 'undefined') window.Chart = Chart;

function parseColor(color) {
  const c = String(color || '').trim();
  if (c.charAt(0) === '#') {
    let h = c.slice(1);
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    if (h.length === 6) {
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
  }
  const m = c.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  return { r: 37, g: 99, b: 235 };
}

export function withAlpha(color, alpha) {
  const { r, g, b } = parseColor(color);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

export function gradientFor(context, color, opts = {}) {
  const chart = context && context.chart;
  const area = chart && chart.chartArea;
  const ctx = chart && chart.ctx;
  const alphaTop = typeof opts.alphaTop === 'number' ? opts.alphaTop : 0.96;
  const alphaBottom = typeof opts.alphaBottom === 'number' ? opts.alphaBottom : 0.62;
  if (!area || !ctx) return withAlpha(color, alphaTop);
  const g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
  g.addColorStop(0, withAlpha(color, alphaTop));
  g.addColorStop(1, withAlpha(color, alphaBottom));
  return g;
}

export function horizontalGradientFor(context, color, opts = {}) {
  const chart = context && context.chart;
  const area = chart && chart.chartArea;
  const ctx = chart && chart.ctx;
  const alphaTop = typeof opts.alphaTop === 'number' ? opts.alphaTop : 0.96;
  const alphaBottom = typeof opts.alphaBottom === 'number' ? opts.alphaBottom : 0.62;
  if (!area || !ctx) return withAlpha(color, alphaTop);
  const g = ctx.createLinearGradient(area.left, 0, area.right, 0);
  g.addColorStop(0, withAlpha(color, alphaTop));
  g.addColorStop(1, withAlpha(color, alphaBottom));
  return g;
}

export function gradientFill(color, opts = {}) {
  return (context) => (opts.horizontal ? horizontalGradientFor(context, color, opts) : gradientFor(context, color, opts));
}

export function multiGradientFill(colors, opts = {}) {
  return (context) => {
    const color = Array.isArray(colors) ? colors[context.dataIndex % colors.length] : colors;
    return opts.horizontal ? horizontalGradientFor(context, color, opts) : gradientFor(context, color, opts);
  };
}

export function chartTokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  return {
    ink: v('--ink', '#0b1b33'), ink2: v('--ink-2', '#21395a'), muted: v('--muted', '#5f7189'),
    surface: v('--surface', '#ffffff'), surface2: v('--surface-2', '#f6f9fe'),
    primary: v('--primary', '#1d4ed8'), primarySoft: v('--primary-soft', '#e4eeff'),
    lightBlue: v('--light-blue', '#0ea5e9'),
    positive: v('--chart-positive', v('--positive-bright', '#16a34a')),
    negative: v('--chart-negative', v('--negative-bright', '#dc2626')),
    warning: v('--chart-warning', v('--warning-bright', '#d97706')),
    grid: v('--chart-grid', 'rgba(11,27,51,0.08)'), border: v('--border', '#d8e4f1')
  };
}

export function baseTooltip(th, formatter) {
  return {
    backgroundColor: th.ink, titleColor: th.surface, bodyColor: th.surface, footerColor: th.surface,
    padding: 10, cornerRadius: 10, boxPadding: 5, usePointStyle: true,
    callbacks: {
      label: function (c) {
        const val = typeof c.raw === 'number' ? c.raw
          : typeof c.parsed === 'number' ? c.parsed
            : c.parsed && typeof c.parsed.x === 'number' ? c.parsed.x
              : c.parsed && typeof c.parsed.y === 'number' ? c.parsed.y : 0;
        if (formatter) return formatter(c, val);
        return ' ' + (c.dataset && c.dataset.label ? c.dataset.label + ': ' : c.label ? c.label + ': ' : '') + window.FinLens.utils.formatINR(val);
      }
    }
  };
}

export function legend(th, display, position) {
  return {
    display: !!display, position: position || 'bottom',
    labels: { color: th.ink2, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 13, font: { size: 11.5, family: 'Poppins' } }
  };
}

export function gridLines(th) {
  return { color: th.grid, borderDash: [4, 4], drawTicks: false };
}

export default function ChartCanvas({ config, title, ariaLabel, empty = false, emptyText = 'No data for this selection.', tall = false, compact = false, testId }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (empty || !canvasRef.current || !config) return undefined;
    const chart = new Chart(canvasRef.current, config);
    chartRef.current = chart;
    return () => {
      try { chart.destroy(); } catch (e) { /* noop */ }
      chartRef.current = null;
    };
  }, [config, empty]);

  return (
    <div className={'chart-box' + (tall ? ' tall' : '') + (compact ? ' compact' : '')}>
      {empty ? (
        <div className="chart-empty" data-testid={testId ? testId + '-empty' : undefined}>{emptyText}</div>
      ) : (
        <canvas ref={canvasRef} role="img" aria-label={ariaLabel} title={title} data-testid={testId} />
      )}
    </div>
  );
}

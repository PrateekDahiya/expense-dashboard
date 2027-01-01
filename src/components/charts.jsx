import React, { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);
Chart.defaults.font.family = '"Poppins", "Segoe UI", sans-serif';
Chart.defaults.color = '#5f7189';
if (typeof window !== 'undefined') window.Chart = Chart;

export function chartTokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  return {
    ink: v('--ink', '#0b1b33'), ink2: v('--ink-2', '#21395a'), muted: v('--muted', '#5f7189'),
    surface: v('--surface', '#ffffff'), surface2: v('--surface-2', '#f6f9fe'),
    primary: v('--primary', '#1d4ed8'), primarySoft: v('--primary-soft', '#e4eeff'),
    lightBlue: v('--light-blue', '#0ea5e9'), positive: v('--positive-bright', '#16a34a'),
    negative: v('--negative-bright', '#dc2626'), warning: v('--warning-bright', '#d97706'),
    grid: v('--chart-grid', 'rgba(11,27,51,0.08)'), border: v('--border', '#d8e4f1')
  };
}

export function baseTooltip(th, formatter) {
  return {
    backgroundColor: th.ink, titleColor: th.surface, bodyColor: th.surface, footerColor: th.surface,
    padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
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
    labels: { color: th.ink2, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 13, font: { size: 11, family: 'Poppins' } }
  };
}

export default function ChartCanvas({ config, title, ariaLabel, empty = false, emptyText = 'No data for this selection.', tall = false, testId }) {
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
    <div className={'chart-box' + (tall ? ' tall' : '')}>
      {empty ? (
        <div className="chart-empty" data-testid={testId ? testId + '-empty' : undefined}>{emptyText}</div>
      ) : (
        <canvas ref={canvasRef} role="img" aria-label={ariaLabel} title={title} data-testid={testId} />
      )}
    </div>
  );
}

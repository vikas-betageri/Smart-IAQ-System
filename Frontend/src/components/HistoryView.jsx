import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw, Table } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatFullTimestamp, formatMetricValue, formatTimestamp } from '../lib/format.js';
import { useI18n } from '../lib/i18n.js';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './SharedUI.jsx';

function HistoryLineChart({ points, unit, precision, gapThresholdMs, timezone }) {
  const { t, language, theme } = useI18n();
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!points || points.length === 0) return null;

  const width = 760;
  const height = 280;
  const margin = { top: 20, right: 20, bottom: 38, left: 54 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const times = points.map((p) => new Date(p.timestamp).getTime());
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const tSpan = maxT - minT || 1;

  const vals = points.map((p) => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const padVal = Math.max((rawMax - rawMin) * 0.12, precision === 0 ? 5 : 1);
  const minV = Math.max(0, rawMin - padVal);
  const maxV = rawMax + padVal;
  const vSpan = maxV - minV || 1;

  const toX = (t) => margin.left + ((t - minT) / tSpan) * plotW;
  const toY = (v) => margin.top + plotH - ((v - minV) / vSpan) * plotH;

  const segments = [];
  const gapBoxes = [];
  let currentSeg = [];

  for (let i = 0; i < points.length; i++) {
    const x = toX(times[i]);
    const y = toY(points[i].value);
    if (i > 0 && times[i] - times[i - 1] > gapThresholdMs) {
      if (currentSeg.length > 0) segments.push(currentSeg);
      gapBoxes.push({ x1: toX(times[i - 1]), x2: x });
      currentSeg = [{ x, y, i }];
    } else {
      currentSeg.push({ x, y, i });
    }
  }
  if (currentSeg.length > 0) segments.push(currentSeg);

  const yTicks = [0, 0.33, 0.66, 1].map((frac) => {
    const v = minV + frac * vSpan;
    return { v, y: toY(v) };
  });

  const xTicks = [0, 0.33, 0.66, 1].map((frac) => {
    const t = minT + frac * tSpan;
    return { t, x: toX(t), label: formatTimestamp(new Date(t).toISOString(), timezone, language) };
  });

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;
  const activeX = hoverIdx !== null && times[hoverIdx] ? toX(times[hoverIdx]) : 0;
  const activeY = hoverIdx !== null && points[hoverIdx] ? toY(points[hoverIdx].value) : 0;
  const lineColor = theme === 'dark' ? '#34D399' : '#0F6B52';

  return (
    <div className="relative">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-slate-500 dark:text-zinc-400 mb-2">
        <span>
          {t('history.unitLabel')}: {unit}
        </span>
        {activePoint ? (
          <span className="font-mono-num text-slate-900 dark:text-zinc-100 font-medium">
            {formatMetricValue(activePoint.value, precision)} {unit} ·{' '}
            {formatFullTimestamp(activePoint.timestamp, timezone, language)}
          </span>
        ) : (
          <span>{t('history.hoverTip')}</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label={`Line chart of historical readings in ${unit}`}
      >
        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={margin.left}
              y1={tick.y}
              x2={width - margin.right}
              y2={tick.y}
              className="stroke-slate-200 dark:stroke-[#242428]"
              strokeDasharray="3 3"
            />
            <text
              x={margin.left - 8}
              y={tick.y + 4}
              textAnchor="end"
              className="fill-slate-500 dark:fill-zinc-400"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatMetricValue(tick.v, precision)}
            </text>
          </g>
        ))}

        {gapBoxes.map((gap, idx) => (
          <g key={idx}>
            <rect
              x={gap.x1}
              y={margin.top}
              width={Math.max(4, gap.x2 - gap.x1)}
              height={plotH}
              className="fill-slate-100 dark:fill-[#1B1B1E]"
            />
            <text
              x={(gap.x1 + gap.x2) / 2}
              y={margin.top + 16}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-zinc-400"
              fontSize="10"
            >
              {t('history.noDataGap')}
            </text>
          </g>
        ))}

        {segments.map((seg, idx) => {
          if (seg.length === 1) {
            return <circle key={idx} cx={seg[0].x} cy={seg[0].y} r="3" fill={lineColor} />;
          }
          const d = seg.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
          return (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke={lineColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {points.map((pt, idx) => {
          const cx = toX(times[idx]);
          const cy = toY(pt.value);
          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={points.length > 80 ? 5 : 7}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onClick={() => setHoverIdx(idx)}
            />
          );
        })}

        {activePoint && (
          <g>
            <line
              x1={activeX}
              y1={margin.top}
              x2={activeX}
              y2={margin.top + plotH}
              stroke={lineColor}
              strokeOpacity="0.45"
              strokeDasharray="2 2"
            />
            <circle cx={activeX} cy={activeY} r="5" fill={lineColor} className="stroke-white dark:stroke-[#121214]" strokeWidth="2" />
          </g>
        )}

        {xTicks.map((tick, idx) => (
          <text
            key={idx}
            x={tick.x}
            y={height - 10}
            textAnchor={idx === 0 ? 'start' : idx === xTicks.length - 1 ? 'end' : 'middle'}
            className="fill-slate-500 dark:fill-zinc-400"
            fontSize="11"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function HistoryView({ devices, selectedDeviceId, initialMetric, onSelectDevice, timezone }) {
  const { t, language } = useI18n();
  const device = devices.find((d) => d.deviceId === selectedDeviceId) || devices[0] || null;
  const supportedMetrics = device?.capabilities || ['pm25', 'vocIndex', 'co2'];

  const [metric, setMetric] = useState(initialMetric || supportedMetrics[0]);
  const [range, setRange] = useState('24h');
  const [viewMode, setViewMode] = useState('chart');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialMetric && supportedMetrics.includes(initialMetric)) {
      setMetric(initialMetric);
    } else if (!supportedMetrics.includes(metric)) {
      setMetric(supportedMetrics[0]);
    }
  }, [device?.deviceId, initialMetric]);

  const fetchHistory = async () => {
    if (!device) return;
    setLoading(true);
    setError('');
    try {
      const activeMetric = supportedMetrics.includes(metric) ? metric : supportedMetrics[0];
      const res = await api.get(
        `/devices/${encodeURIComponent(device.deviceId)}/readings?metric=${encodeURIComponent(activeMetric)}&range=${encodeURIComponent(range)}`
      );
      setData(res);
    } catch (err) {
      setError(err.message || 'Could not load reading history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [device?.deviceId, metric, range]);

  if (!device) {
    return (
      <EmptyState
        icon={BarChart3}
        title={t('devices.noDevicesTitle')}
        description={t('devices.noDevicesDesc')}
      />
    );
  }

  const def = data?.definition;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">{t('history.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">{t('history.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={fetchHistory}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#141416] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#1E1E22] rounded-lg self-start sm:self-center whitespace-nowrap"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t('history.refresh')}</span>
        </button>
      </div>

      {/* Controls Bar */}
      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          <div>
            <label htmlFor="hist-device" className="block text-xs font-medium text-slate-500 dark:text-zinc-400 mb-1">
              {t('history.monitor')}
            </label>
            <select
              id="hist-device"
              value={device.deviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
            >
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.friendlyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="hist-metric" className="block text-xs font-medium text-slate-500 dark:text-zinc-400 mb-1">
              {t('history.parameter')}
            </label>
            <select
              id="hist-metric"
              value={supportedMetrics.includes(metric) ? metric : supportedMetrics[0]}
              onChange={(e) => setMetric(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
            >
              {supportedMetrics.map((mKey) => (
                <option key={mKey} value={mKey}>
                  {mKey === 'pm25' ? 'PM2.5 (µg/m³)' : mKey === 'voc' ? 'TVOC (ppb)' : mKey === 'vocIndex' ? 'VOC Index' : 'CO₂ (ppm)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 pt-1 lg:pt-4">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#1B1B1E] rounded-lg" role="group" aria-label="Time range">
            {[
              { key: '24h', label: t('history.range24h') },
              { key: '7d', label: t('history.range7d') },
              { key: '30d', label: t('history.range30d') },
            ].map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => setRange(preset.key)}
                className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  range === preset.key
                    ? 'bg-white dark:bg-[#111113] text-slate-900 dark:text-zinc-100 shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#1B1B1E] rounded-lg" role="group" aria-label="Display format">
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'chart'
                  ? 'bg-white dark:bg-[#111113] text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('history.chart')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#111113] text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              <Table className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('history.table')}</span>
            </button>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchHistory} />}

      {loading && !data ? (
        <LoadingSkeleton rows={2} />
      ) : data && data.points.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={t('history.noDataTitle')}
          description={`${device.friendlyName} (${range})`}
        />
      ) : (
        data && (
          <div className="space-y-4">
            {data.summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('history.minimum')}</div>
                  <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-zinc-100 mt-1">
                    {formatMetricValue(data.summary.min, def?.precision)}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">{def?.unit}</span>
                  </div>
                </div>
                <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('history.average')}</div>
                  <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-zinc-100 mt-1">
                    {formatMetricValue(data.summary.avg, def?.precision)}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">{def?.unit}</span>
                  </div>
                </div>
                <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('history.maximum')}</div>
                  <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-zinc-100 mt-1">
                    {formatMetricValue(data.summary.max, def?.precision)}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">{def?.unit}</span>
                  </div>
                </div>
                <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('history.completeness')}</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-1.5">
                    {data.hasGaps
                      ? `${data.gapCount} ${data.gapCount > 1 ? t('history.gapsDetected') : t('history.gapDetected')}`
                      : `${data.summary.count} ${t('history.readingsCount')}`}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4 sm:p-6">
              {viewMode === 'chart' ? (
                <HistoryLineChart
                  points={data.points}
                  unit={def?.unit || ''}
                  precision={def?.precision ?? 1}
                  gapThresholdMs={data.gapThresholdMs}
                  timezone={timezone}
                />
              ) : (
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="border-b border-slate-200 dark:border-[#242428] text-xs text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-[#18181B]">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">{t('history.timestamp')}</th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          {def?.label} ({def?.unit})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#222226]">
                      {[...data.points].reverse().map((pt, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#18181B]">
                          <td className="py-2.5 px-3 font-mono-num text-xs text-slate-700 dark:text-zinc-300">
                            {formatFullTimestamp(pt.timestamp, timezone, language)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-sm font-medium text-slate-900 dark:text-zinc-100 text-right">
                            {formatMetricValue(pt.value, def?.precision)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}

import { Building2, Check, Clock, Copy, Crosshair, X } from '@lucide/solid';
import { For, Show, createSignal } from 'solid-js';
import { THEME } from '../../config/theme';
import { t } from '../../i18n';
import type { Station } from '../../types/station';
import type { StationBoardData } from '../../types/tracking';
import { getTrainColor, type Train } from '../../types/train';
import { findLiveTrain, formatTimeMs, getDelayBadgeStyle } from './sidebarUtils';

export interface StationDetailPanelProps {
  station: Station;
  trains: Train[];
  board?: StationBoardData;
  copied: boolean;
  onCopyJson: (data: unknown) => void;
  onClose: () => void;
  onFocusStation?: (station: Station) => void;
  onSelectTrain: (train: Train | null) => void;
  onFocusTrain: (train: Train) => void;
}

export function StationDetailPanel(props: StationDetailPanelProps) {
  const [boardTab, setBoardTab] = createSignal<'departures' | 'arrivals'>('departures');

  const rows = () => {
    const b = props.board;
    if (!b) return [];
    return boardTab() === 'departures' ? b.departures : b.arrivals;
  };

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div
        class="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3.5"
        style={{ 'border-color': THEME.ui.border }}
      >
        <div class="min-w-0 flex">
          <div class="flex flex-wrap items-center gap-2">
            <Building2
              size={16}
              class="shrink-0"
              style={{
                color:
                  props.station.reconstruction > 0
                    ? THEME.stations.reconstruction
                    : THEME.ui.accent,
              }}
            />
            <h2
              class="text-base font-bold"
              style={{ color: THEME.ui.textPrimary }}
            >
              {props.station.name}
            </h2>
            <Show when={props.station.reconstruction > 0}>
              <span
                class="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  'background-color': `${THEME.stations.reconstruction}33`,
                  color: THEME.stations.reconstruction,
                }}
              >
                {t('reconstruction')}
              </span>
            </Show>
          </div>
        </div>
        <button
          type="button"
          onClick={() => props.onClose()}
          aria-label={t('close')}
          class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center justify-center rounded-lg transition"
          style={{ color: THEME.ui.textSecondary }}
        >
          <X size={15} />
        </button>
      </div>

      <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-sm">
        <Show when={props.onFocusStation}>
          <nav class="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => props.onFocusStation?.(props.station)}
              class="theme-hover-surface flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
              style={{
                'border-color': THEME.ui.border,
                color: THEME.ui.textPrimary,
              }}
            >
              <Crosshair size={13} />
              <span>{t('locate')}</span>
            </button>
          </nav>
        </Show>

        {/* Station Telemetry */}
        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div
            class="rounded-lg border p-2.5"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
            }}
          >
            <div style={{ color: THEME.ui.textMuted }}>{t('coordinates')}</div>
            <div class="mt-0.5 font-mono" style={{ color: THEME.ui.textPrimary }}>
              {props.station.lat.toFixed(4)}°, {props.station.lon.toFixed(4)}°
            </div>
          </div>
          <div
            class="rounded-lg border p-2.5"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
            }}
          >
            <div style={{ color: THEME.ui.textMuted }}>{t('importance')}</div>
            <div class="mt-0.5 font-mono" style={{ color: THEME.ui.textPrimary }}>
              {props.station.importance !== null
                ? props.station.importance.toFixed(2)
                : t('notAvailable')}
            </div>
          </div>
        </div>

        {/* Station Timetable (from TrainMapLib) */}
        <div
          class="rounded-xl border p-3.5"
          style={{
            'background-color': THEME.ui.bgPrimary,
            'border-color': THEME.ui.border,
          }}
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <Clock size={13} style={{ color: THEME.ui.textSecondary }} />
              <span
                class="text-xs font-medium uppercase"
                style={{ color: THEME.ui.textSecondary }}
              >
                {t('timetables')}
              </span>
            </div>
            <div
              class="flex items-center rounded-lg border p-0.5"
              style={{
                'background-color': THEME.ui.bgSurface,
                'border-color': THEME.ui.border,
              }}
            >
              <button
                type="button"
                onClick={() => setBoardTab('departures')}
                class="rounded-md px-2 py-0.5 text-[11px] font-semibold transition"
                style={
                  boardTab() === 'departures'
                    ? {
                        'background-color': `${THEME.ui.accent}33`,
                        color: THEME.ui.accent,
                      }
                    : { color: THEME.ui.textSecondary }
                }
              >
                {t('departures')}
              </button>
              <button
                type="button"
                onClick={() => setBoardTab('arrivals')}
                class="rounded-md px-2 py-0.5 text-[11px] font-semibold transition"
                style={
                  boardTab() === 'arrivals'
                    ? {
                        'background-color': `${THEME.ui.accent}33`,
                        color: THEME.ui.accent,
                      }
                    : { color: THEME.ui.textSecondary }
                }
              >
                {t('arrivals')}
              </button>
            </div>
          </div>

          <Show
            when={props.board}
            fallback={
              <div
                class="mt-3 py-4 text-center text-xs"
                style={{ color: THEME.ui.textMuted }}
              >
                {t('loadingTimetable')}
              </div>
            }
          >
            {(b) => (
              <Show
                when={!b().error}
                fallback={
                  <div class="mt-2 text-xs" style={{ color: THEME.trains.delayHeavy }}>
                    {b().error}
                  </div>
                }
              >
                <div class="mt-2.5 divide-y divide-zinc-800/70">
                  <For
                    each={rows()}
                    fallback={
                      <div
                        class="py-3 text-center text-xs"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        {t('noEntries')}
                      </div>
                    }
                  >
                    {(row) => {
                      const liveTrain = () =>
                        findLiveTrain(props.trains, row.train_type, row.train_number);
                      return (
                        <button
                          type="button"
                          disabled={!liveTrain()}
                          onClick={() => {
                            const tr = liveTrain();
                            if (!tr) return;
                            props.onSelectTrain(tr);
                            props.onFocusTrain(tr);
                          }}
                          class={[
                            'flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-2 text-left text-xs transition',
                            liveTrain()
                              ? 'theme-hover-surface cursor-pointer'
                              : 'cursor-default opacity-75',
                          ]}
                        >
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                              <Show when={liveTrain()}>
                                {(tr) => (
                                  <span
                                    class="h-2 w-2 shrink-0 rounded-full"
                                    style={{ 'background-color': getTrainColor(tr()) }}
                                  />
                                )}
                              </Show>
                              <span
                                class="font-mono font-semibold"
                                style={{ color: THEME.ui.textPrimary }}
                              >
                                {formatTimeMs(row.time_ms)}
                              </span>
                              <span
                                class="font-semibold"
                                style={{ color: THEME.ui.accent }}
                              >
                                {row.train_type} {row.train_number}
                              </span>
                              <Show when={row.line}>
                                <span
                                  class="rounded px-1 py-0.2 text-[10px]"
                                  style={{
                                    'background-color': THEME.ui.bgElevated,
                                    color: THEME.ui.textSecondary,
                                  }}
                                >
                                  {row.line}
                                </span>
                              </Show>
                            </div>
                            <div
                              class="mt-0.5 truncate"
                              style={{ color: THEME.ui.textSecondary }}
                            >
                              {row.destination || row.direction.join(' → ')}
                            </div>
                          </div>

                          <div class="shrink-0 text-right">
                            <Show when={row.stand || row.track}>
                              <div
                                class="font-mono text-[11px]"
                                style={{ color: THEME.ui.textMuted }}
                              >
                                {row.stand}
                                <Show when={row.track}>/{row.track}</Show>
                              </div>
                            </Show>
                            <Show when={(row.delay_min ?? 0) > 0}>
                              <span
                                class="inline-block rounded px-1 py-0.5 font-mono text-[10px]"
                                style={getDelayBadgeStyle(row.delay_min ?? 0)}
                              >
                                +{row.delay_min}m
                              </span>
                            </Show>
                          </div>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </Show>
            )}
          </Show>
        </div>

        <div class="flex items-center justify-between gap-2 pt-1">
          <span
            title={props.station.sr70}
            class="min-w-0 truncate font-mono text-[11px]"
            style={{ color: THEME.ui.textMuted }}
          >
            SR70: {props.station.sr70}
          </span>
          <button
            type="button"
            onClick={() => props.onCopyJson(props.station)}
            class="theme-hover-text theme-hover-surface flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition"
            style={{
              'border-color': THEME.ui.border,
              'background-color': THEME.ui.bgPrimary,
              color: THEME.ui.textSecondary,
            }}
          >
            <Show when={props.copied} fallback={<Copy size={11} />}>
              <Check size={11} style={{ color: THEME.trains.regional }} />
            </Show>
            <span>{props.copied ? t('copied') : t('copyJson')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

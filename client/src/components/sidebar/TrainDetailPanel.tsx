import { Check, Copy, Crosshair, X } from '@lucide/solid';
import { For, Show } from 'solid-js';
import { THEME } from '../../config/theme';
import { t } from '../../i18n';
import type { Station } from '../../types/station';
import type { TrackedTrainDetail } from '../../types/tracking';
import { formatTrainTitle, getTrainColor, type Train } from '../../types/train';
import { findStation, formatTimeMs, getDelayBadgeStyle } from './sidebarUtils';

export interface TrainDetailPanelProps {
  train: Train;
  stations: Station[];
  detail?: TrackedTrainDetail;
  copied: boolean;
  onCopyJson: (data: unknown) => void;
  onClose: () => void;
  onFocusTrain: (train: Train) => void;
  onSelectStation?: (station: Station | null) => void;
}

export function TrainDetailPanel(props: TrainDetailPanelProps) {
  const activeDelayMin = () =>
    props.detail?.delay_min ?? props.train.delay_min ?? 0;

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div
        class="flex shrink-0 items-start justify-between gap-2 border-b px-4 py-3.5"
        style={{ 'border-color': THEME.ui.border }}
      >
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ 'background-color': getTrainColor(props.train) }}
            />
            <h2
              class="text-base font-bold"
              style={{ color: THEME.ui.textPrimary }}
            >
              {formatTrainTitle(props.train)}
            </h2>
            <Show when={props.train.flags === 1}>
              <span
                class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  'background-color': `${THEME.trains.nadBus}33`,
                  color: THEME.trains.nadBus,
                }}
              >
                {t('nadBadge')}
              </span>
            </Show>
            <Show when={props.train.diversion > 0}>
              <span
                class="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  'background-color': `${THEME.stations.reconstruction}33`,
                  color: THEME.stations.reconstruction,
                }}
              >
                {t('diversionBadge')}
              </span>
            </Show>
          </div>
          <p
            class="mt-0.5 truncate text-xs"
            style={{ color: THEME.ui.textSecondary }}
          >
            {props.train.carrier || '—'}
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => props.onClose()}
            aria-label={t('close')}
            class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center justify-center rounded-lg border transition"
            style={{
              color: THEME.ui.textSecondary,
              'border-color': THEME.ui.border,
            }}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-sm">
        <nav class="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => props.onFocusTrain(props.train)}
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

        {/* Delay & Route Summary */}
        <div
          class="rounded-xl border p-3.5"
          style={{
            'background-color': THEME.ui.bgPrimary,
            'border-color': THEME.ui.border,
          }}
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span
              class="text-xs font-medium uppercase"
              style={{ color: THEME.ui.textSecondary }}
            >
              {t('route')}
            </span>
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="rounded-md px-2 py-0.5 font-mono text-xs font-semibold"
                style={getDelayBadgeStyle(props.train.delay_min)}
              >
                {t('delay')}: {props.train.delay_text || `${props.train.delay_min} min`}
              </span>
              <Show
                when={
                  props.detail?.delay_min !== null &&
                  props.detail?.delay_min !== undefined
                }
              >
                {(() => {
                  const predDelay = () => props.detail!.delay_min!;
                  return (
                    <span
                      class="rounded-md border px-2 py-0.5 font-mono text-xs font-semibold"
                      style={{
                        ...getDelayBadgeStyle(predDelay()),
                        'border-color': `${THEME.ui.accent}66`,
                      }}
                    >
                      {t('predictedDelay')}: {predDelay()} min
                    </span>
                  );
                })()}
              </Show>
            </div>
          </div>
          <div
            class="mt-2 flex flex-wrap items-center gap-1.5 text-sm font-semibold"
            style={{ color: THEME.ui.textPrimary }}
          >
            {(() => {
              const origSt = () => findStation(props.stations, null, props.train.origin);
              const destSt = () =>
                findStation(props.stations, null, props.train.destination);
              return (
                <>
                  <Show
                    when={origSt()}
                    fallback={<span>{props.train.origin || '—'}</span>}
                  >
                    {(st) => (
                      <button
                        type="button"
                        onClick={() => props.onSelectStation?.(st())}
                        class="text-left hover:underline decoration-dotted underline-offset-4 transition hover:opacity-80"
                      >
                        {props.train.origin}
                      </button>
                    )}
                  </Show>
                  <span style={{ color: THEME.ui.textMuted }}>→</span>
                  <Show
                    when={destSt()}
                    fallback={<span>{props.train.destination || '—'}</span>}
                  >
                    {(st) => (
                      <button
                        type="button"
                        onClick={() => props.onSelectStation?.(st())}
                        class="text-left hover:underline decoration-dotted underline-offset-4 transition hover:opacity-80"
                      >
                        {props.train.destination}
                      </button>
                    )}
                  </Show>
                </>
              );
            })()}
          </div>
        </div>

        {/* Station Progress */}
        <div
          class="space-y-3 rounded-xl border p-3.5"
          style={{
            'background-color': THEME.ui.bgPrimary,
            'border-color': THEME.ui.border,
          }}
        >
          <div>
            <div
              class="text-[11px] font-medium uppercase"
              style={{ color: THEME.ui.textSecondary }}
            >
              {t('lastConfirmedStation')}
            </div>
            <div
              class="mt-0.5 font-semibold"
              style={{ color: THEME.ui.textPrimary }}
            >
              {(() => {
                const st = () =>
                  findStation(
                    props.stations,
                    props.train.confirmed_sr70,
                    props.train.confirmed_station,
                  );
                return (
                  <Show
                    when={st()}
                    fallback={<span>{props.train.confirmed_station || '—'}</span>}
                  >
                    {(station) => (
                      <button
                        type="button"
                        onClick={() => props.onSelectStation?.(station())}
                        class="text-left hover:underline decoration-dotted underline-offset-4 transition hover:opacity-80"
                      >
                        {props.train.confirmed_station}
                      </button>
                    )}
                  </Show>
                );
              })()}
              <Show when={props.train.confirmed_sr70}>
                <span
                  class="ml-1.5 font-mono text-xs font-normal"
                  style={{ color: THEME.ui.textMuted }}
                >
                  SR70:{props.train.confirmed_sr70}
                </span>
              </Show>
            </div>
            <Show
              when={
                props.train.next_station_note &&
                props.train.next_station_note !== props.train.next_station
              }
            >
              <div
                class="mt-0.5 text-xs"
                style={{ color: THEME.ui.textSecondary }}
              >
                {t('note')}: {props.train.next_station_note}
              </div>
            </Show>
            <div
              class="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs"
              style={{ color: THEME.ui.textSecondary }}
            >
              <span>
                {t('schedDep')}: {props.train.scheduled_dep || '—'}
              </span>
              <span>
                {t('expDep')}: {props.train.expected_dep || '—'}
              </span>
            </div>
          </div>

          <div class="h-px" style={{ 'background-color': THEME.ui.border }} />

          <div>
            <div
              class="text-[11px] font-medium uppercase"
              style={{ color: THEME.ui.textSecondary }}
            >
              {t('nextStation')}
            </div>
            <div
              class="mt-0.5 font-semibold"
              style={{ color: THEME.ui.textPrimary }}
            >
              {(() => {
                const st = () =>
                  findStation(
                    props.stations,
                    props.train.next_station_sr70,
                    props.train.next_station,
                  );
                return (
                  <Show
                    when={st()}
                    fallback={<span>{props.train.next_station || '—'}</span>}
                  >
                    {(station) => (
                      <button
                        type="button"
                        onClick={() => props.onSelectStation?.(station())}
                        class="text-left hover:underline decoration-dotted underline-offset-4 transition hover:opacity-80"
                      >
                        {props.train.next_station}
                      </button>
                    )}
                  </Show>
                );
              })()}
              <Show when={props.train.next_station_sr70}>
                <span
                  class="ml-1.5 font-mono text-xs font-normal"
                  style={{ color: THEME.ui.textMuted }}
                >
                  SR70:{props.train.next_station_sr70}
                </span>
              </Show>
            </div>
            <div
              class="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs"
              style={{ color: THEME.ui.textSecondary }}
            >
              <span>
                {t('schedArr')}: {props.train.scheduled_arr || '—'}
              </span>
              <span>
                {t('expArr')}: {props.train.expected_arr || '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Tracked Train Route & Stops */}
        <div
          class="rounded-xl border p-3.5"
          style={{
            'background-color': THEME.ui.bgPrimary,
            'border-color': `${THEME.ui.accent}55`,
          }}
        >
          <div class="flex items-center justify-between gap-2">
            <span
              class="text-xs font-medium uppercase"
              style={{ color: THEME.ui.accent }}
            >
              {t('routeStops')}
            </span>
          </div>

          <Show
            when={props.detail}
            fallback={
              <div
                class="mt-2 py-2 text-xs"
                style={{ color: THEME.ui.textMuted }}
              >
                {t('loadingTimetable')}
              </div>
            }
          >
            {(d) => (
              <>
                <Show when={d().error && d().stops.length === 0}>
                  <div
                    class="mt-2 text-xs"
                    style={{ color: THEME.trains.delayHeavy }}
                  >
                    {d().error}
                  </div>
                </Show>
                <Show when={d().stops.length > 0}>
                  <div class="mt-2 max-h-56 divide-y divide-zinc-800/70 overflow-y-auto">
                    <For each={d().stops}>
                      {(stop, idx) => {
                        const isNextStation = () => idx() === d().next_station;
                        const baseMs = () => stop.departure_ms ?? stop.arrival_ms;
                        const delayedMs = () => {
                          const b = baseMs();
                          const dm = activeDelayMin();
                          return b !== null && dm !== 0 ? b + dm * 60_000 : null;
                        };
                        const stopStation = () =>
                          findStation(props.stations, null, stop.name);

                        return (
                          <button
                            type="button"
                            disabled={!stopStation()}
                            onClick={() => {
                              const st = stopStation();
                              if (st) props.onSelectStation?.(st);
                            }}
                            class={[
                              'flex w-full items-center justify-between gap-2 rounded px-1 py-1.5 text-left text-xs transition',
                              stopStation()
                                ? 'theme-hover-surface cursor-pointer'
                                : 'cursor-default',
                            ]}
                          >
                            <span
                              class="truncate"
                              style={{
                                color: isNextStation()
                                  ? THEME.ui.accent
                                  : THEME.ui.textSecondary,
                              }}
                            >
                              {stop.name}
                            </span>
                            <div
                              class="flex shrink-0 items-center gap-2 font-mono text-[11px]"
                              style={{
                                color: isNextStation()
                                  ? THEME.ui.accent
                                  : THEME.ui.textSecondary,
                              }}
                            >
                              <Show
                                when={delayedMs() !== null}
                                fallback={<span>{formatTimeMs(baseMs())}</span>}
                              >
                                <span
                                  class="line-through opacity-60"
                                  style={{ color: THEME.ui.textMuted }}
                                >
                                  {formatTimeMs(baseMs())}
                                </span>
                                <span
                                  style={{
                                    color:
                                      activeDelayMin() >= 15
                                        ? THEME.trains.delayHeavy
                                        : activeDelayMin() >= 5
                                          ? THEME.trains.delayModerate
                                          : THEME.ui.textPrimary,
                                  }}
                                >
                                  {formatTimeMs(delayedMs())}
                                </span>
                              </Show>
                              <Show when={stop.stand}>
                                <span style={{ color: THEME.ui.textMuted }}>
                                  {stop.stand}
                                </span>
                              </Show>
                            </div>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </>
            )}
          </Show>
        </div>

        {/* Telemetry */}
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
              {props.train.lat.toFixed(4)}°, {props.train.lon.toFixed(4)}°
            </div>
          </div>
          <div
            class="rounded-lg border p-2.5"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
            }}
          >
            <div style={{ color: THEME.ui.textMuted }}>{t('azimuth')}</div>
            <div class="mt-0.5 font-mono" style={{ color: THEME.ui.textPrimary }}>
              {props.train.azimuth !== null
                ? `${Math.round(props.train.azimuth)}°`
                : t('notAvailable')}
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-1">
          <span
            title={props.train.id}
            class="min-w-0 truncate font-mono text-[11px]"
            style={{ color: THEME.ui.textMuted }}
          >
            ID: {props.train.id}
          </span>
          <button
            type="button"
            onClick={() => props.onCopyJson(props.train)}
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

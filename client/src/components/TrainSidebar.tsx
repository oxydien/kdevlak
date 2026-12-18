import {
  Building2,
  Check,
  Clock,
  Copy,
  Crosshair,
  PanelRightCloseIcon,
  X,
} from '@lucide/solid';
import { For, Show, createSignal } from 'solid-js';
import { THEME } from '../config/theme';
import { t } from '../i18n';
import type { Station } from '../types/station';
import type { StationBoardData, TrackedTrainDetail } from '../types/tracking';
import { formatTrainTitle, getTrainColor, type Train } from '../types/train';

export interface TrainSidebarProps {
  trains: Train[];
  stations?: Station[];
  matchingStations?: Station[];
  selectedTrain: Train | null;
  selectedStation?: Station | null;
  trackedIds?: string[];
  trackedDetails?: Record<string, TrackedTrainDetail>;
  stationBoards?: Record<string, StationBoardData>;
  onSelectTrain: (train: Train | null) => void;
  onSelectStation?: (station: Station | null) => void;
  onFocusTrain: (train: Train) => void;
  onFocusStation?: (station: Station) => void;
  onCollapse?: () => void;
}

function formatTimeMs(ms: number | null): string {
  if (ms === null) return '—';
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
}

function getDelayBadgeStyle(delayMin: number) {
  if (delayMin >= 15) {
    return {
      'background-color': `${THEME.trains.delayHeavy}33`,
      color: THEME.trains.delayHeavy,
    };
  }
  if (delayMin >= 5) {
    return {
      'background-color': `${THEME.trains.delayModerate}33`,
      color: THEME.trains.delayModerate,
    };
  }
  return {
    'background-color': `${THEME.trains.regional}26`,
    color: THEME.trains.regional,
  };
}

export function TrainSidebar(props: TrainSidebarProps) {
  const [copied, setCopied] = createSignal(false);
  const [boardTab, setBoardTab] = createSignal<'departures' | 'arrivals'>('departures');
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  const findLiveTrain = (trainType: string, trainNumber: string): Train | undefined => {
    const num = trainNumber.trim();
    const ty = trainType.trim().toLowerCase();
    return (
      props.trains.find(
        (tr) => tr.train_number.trim() === num && tr.train_type.trim().toLowerCase() === ty,
      ) ?? props.trains.find((tr) => tr.train_number.trim() === num)
    );
  };

  const findStation = (
    sr70?: string | null,
    name?: string | null,
  ): Station | undefined => {
    const list = props.stations ?? [];
    if (list.length === 0) return undefined;
    const code = sr70?.trim();
    if (code) {
      const byCode = list.find(
        (st) => st.sr70.trim() === code || st.sr70.trim().startsWith(code),
      );
      if (byCode) return byCode;
    }
    const norm = name?.trim().toLowerCase();
    if (norm) {
      return list.find((st) => st.name.trim().toLowerCase() === norm);
    }
    return undefined;
  };

  const copyJson = async (data: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is unavailable
    }
  };

  return (
    <aside
      class="flex h-full min-h-0 w-full flex-col border-t lg:w-96 lg:border-t-0 lg:border-l"
      style={{
        'background-color': THEME.ui.bgSurface,
        'border-color': THEME.ui.border,
      }}
    >
      <Show
        when={props.selectedTrain}
        fallback={
          <Show
            when={props.selectedStation}
            fallback={
              <div class="flex min-h-0 flex-1 flex-col">
                <div
                  class="flex shrink-0 items-center justify-between border-b px-4 py-3"
                  style={{ 'border-color': THEME.ui.border }}
                >
                  <h2
                    class="text-sm font-semibold tracking-wide uppercase"
                    style={{ color: THEME.ui.textPrimary }}
                  >
                    {t('activeTrains')}
                  </h2>
                  <div class="flex items-center gap-2">
                    <span
                      class="rounded-full px-2.5 py-0.5 font-mono text-xs"
                      style={{
                        'background-color': THEME.ui.bgElevated,
                        color: THEME.ui.textPrimary,
                      }}
                    >
                      {props.trains.length}
                    </span>
                    <Show when={props.onCollapse}>
                      <button
                        type="button"
                        onClick={() => props.onCollapse?.()}
                        class="theme-hover-text hidden h-7 w-7 items-center justify-center rounded-md text-xs transition lg:flex"
                        style={{
                          'background-color': THEME.ui.bgElevated,
                          color: THEME.ui.textSecondary,
                        }}
                        title={t('close')}
                        aria-label={t('close')}
                      >
                        <PanelRightCloseIcon />
                      </button>
                    </Show>
                  </div>
                </div>

                <div class="theme-divide min-h-0 flex-1 divide-y overflow-y-auto">
                  <Show when={(props.matchingStations?.length ?? 0) > 0}>
                    <div
                      class="px-4 py-2 text-[11px] font-semibold tracking-wider uppercase"
                      style={{
                        'background-color': THEME.ui.bgPrimary,
                        color: THEME.ui.textMuted,
                      }}
                    >
                      {t('stationsSection')} ({props.matchingStations!.length})
                    </div>
                    <For each={props.matchingStations}>
                      {(st) => (
                        <button
                          type="button"
                          onClick={() => {
                            props.onSelectStation?.(st);
                            props.onFocusStation?.(st);
                          }}
                          class="theme-hover-surface flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition"
                        >
                          <div class="flex min-w-0 items-center gap-2">
                            <Building2
                              size={14}
                              class="shrink-0"
                              style={{
                                color:
                                  st.reconstruction > 0
                                    ? THEME.stations.reconstruction
                                    : THEME.stations.majorDot,
                              }}
                            />
                            <span
                              class="truncate text-sm font-medium"
                              style={{ color: THEME.ui.textPrimary }}
                            >
                              {st.name}
                            </span>
                          </div>
                          <span
                            class="shrink-0 font-mono text-[11px]"
                            style={{ color: THEME.ui.textMuted }}
                          >
                            SR70:{st.sr70}
                          </span>
                        </button>
                      )}
                    </For>
                  </Show>

                  <For
                    each={props.trains.slice(0, 150)}
                    fallback={
                      <div
                        class="px-4 py-10 text-center text-sm"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        {t('noMatchingTrains')}
                      </div>
                    }
                  >
                    {(train) => (
                      <div class="theme-hover-surface flex w-full items-start justify-between gap-2 border-(--ui-border) px-4 py-3.5 transition">
                        <button
                          type="button"
                          onClick={() => {
                            props.onSelectTrain(train);
                            props.onFocusTrain(train);
                          }}
                          class="min-w-0 flex-1 text-left"
                        >
                          <div class="flex items-center gap-2">
                            <span
                              class="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ 'background-color': getTrainColor(train) }}
                            />
                            <span
                              class="truncate text-sm font-semibold"
                              style={{ color: THEME.ui.textPrimary }}
                            >
                              {formatTrainTitle(train)}
                            </span>
                            <Show when={train.flags === 1}>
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
                            <Show when={train.diversion > 0}>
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
                          <div
                            class="mt-0.5 truncate text-xs"
                            style={{ color: THEME.ui.textSecondary }}
                          >
                            {train.origin} → {train.destination}
                          </div>
                          <div
                            class="mt-0.5 truncate text-[11px]"
                            style={{ color: THEME.ui.textMuted }}
                          >
                            {train.confirmed_station} → {train.next_station}
                          </div>
                        </button>

                        <div class="flex shrink-0 items-center gap-1.5">
                          <span
                            class="inline-block rounded px-1.5 py-0.5 font-mono text-xs font-medium"
                            style={getDelayBadgeStyle(train.delay_min)}
                          >
                            {train.delay_text || `${train.delay_min} min`}
                          </span>
                        </div>
                      </div>
                    )}
                  </For>
                  <Show when={props.trains.length > 150}>
                    <div
                      class="px-4 py-3 text-center text-xs"
                      style={{ color: THEME.ui.textMuted }}
                    >
                      {t('showingFirst', { shown: 150, total: props.trains.length })}
                    </div>
                  </Show>
                </div>
              </div>
            }
          >
            {(station) => (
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
                            station().reconstruction > 0
                              ? THEME.stations.reconstruction
                              : THEME.ui.accent,
                        }}
                      />
                      <h2
                        class="text-base font-bold"
                        style={{ color: THEME.ui.textPrimary }}
                      >
                        {station().name}
                      </h2>
                      <Show when={station().reconstruction > 0}>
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
                    onClick={() => props.onSelectStation?.(null)}
                    aria-label={t('close')}
                    class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center justify-center rounded-lg transition"
                    style={{ color: THEME.ui.textSecondary }}
                  >
                    <X size={15} />
                  </button>
                </div>

                <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-sm">
                  <nav class="flex items-center justify-end gap-2">
                    <div class="flex shrink-0 items-center gap-1">
                      <Show when={props.onFocusStation}>
                        <button
                          type="button"
                          onClick={() => props.onFocusStation?.(station())}
                          class="theme-hover-surface flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
                          style={{
                            'border-color': THEME.ui.border,
                            color: THEME.ui.textPrimary,
                          }}
                        >
                          <Crosshair size={13} />
                          <span>{t('locate')}</span>
                        </button>
                      </Show>

                    </div>
                  </nav>

                  {/* Station Telemetry */}
                  <div class="grid grid-cols-2 gap-2.5 text-xs">
                    <div
                      class="rounded-lg border p-2.5"
                      style={{
                        'background-color': THEME.ui.bgPrimary,
                        'border-color': THEME.ui.border,
                      }}
                    >
                      <div style={{ color: THEME.ui.textMuted }}>
                        {t('coordinates')}
                      </div>
                      <div
                        class="mt-0.5 font-mono"
                        style={{ color: THEME.ui.textPrimary }}
                      >
                        {station().lat.toFixed(4)}°, {station().lon.toFixed(4)}°
                      </div>
                    </div>
                    <div
                      class="rounded-lg border p-2.5"
                      style={{
                        'background-color': THEME.ui.bgPrimary,
                        'border-color': THEME.ui.border,
                      }}
                    >
                      <div style={{ color: THEME.ui.textMuted }}>
                        {t('importance')}
                      </div>
                      <div
                        class="mt-0.5 font-mono"
                        style={{ color: THEME.ui.textPrimary }}
                      >
                        {station().importance !== null
                          ? station().importance!.toFixed(2)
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

                    {(() => {
                      const board = () => props.stationBoards?.[station().sr70];
                      const rows = () => {
                        const b = board();
                        if (!b) return [];
                        return boardTab() === 'departures' ? b.departures : b.arrivals;
                      };
                      return (
                        <Show
                          when={board()}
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
                                <div
                                  class="mt-2 text-xs"
                                  style={{ color: THEME.trains.delayHeavy }}
                                >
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
                                      findLiveTrain(row.train_type, row.train_number);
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
                                              {row.stand}<Show when={row.track}>/{row.track}</Show>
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
                      );
                    })()}
                  </div>

                  <div class="flex items-center justify-between gap-2 pt-1">
                    <span
                      title={station().sr70}
                      class="min-w-0 truncate font-mono text-[11px]"
                      style={{ color: THEME.ui.textMuted }}
                    >
                      SR70: {station().sr70}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyJson(station())}
                      class="theme-hover-text theme-hover-surface flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition"
                      style={{
                        'border-color': THEME.ui.border,
                        'background-color': THEME.ui.bgPrimary,
                        color: THEME.ui.textSecondary,
                      }}
                    >
                      <Show when={copied()} fallback={<Copy size={11} />}>
                        <Check size={11} style={{ color: THEME.trains.regional }} />
                      </Show>
                      <span>{copied() ? t('copied') : t('copyJson')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Show>
        }
      >
        {(train) => (
          <div class="flex min-h-0 flex-1 flex-col">
            <div
              class="flex shrink-0 items-start justify-between gap-2 border-b px-4 py-3.5"
              style={{ 'border-color': THEME.ui.border }}
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ 'background-color': getTrainColor(train()) }}
                  />
                  <h2
                    class="text-base font-bold"
                    style={{ color: THEME.ui.textPrimary }}
                  >
                    {formatTrainTitle(train())}
                  </h2>
                  <Show when={train().flags === 1}>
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
                  <Show when={train().diversion > 0}>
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
                  {train().carrier || '—'}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => props.onSelectTrain(null)}
                  aria-label={t('close')}
                  class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center border justify-center rounded-lg transition"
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
              {/* Navigation */}
              <nav class="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => props.onFocusTrain(train())}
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
                      style={getDelayBadgeStyle(train().delay_min)}
                    >
                      {t('delay')}: {train().delay_text || `${train().delay_min} min`}
                    </span>
                  </div>
                </div>
                <div
                  class="mt-2 flex flex-wrap items-center gap-1.5 text-sm font-semibold"
                  style={{ color: THEME.ui.textPrimary }}
                >
                  {(() => {
                    const origSt = () => findStation(null, train().origin);
                    const destSt = () => findStation(null, train().destination);
                    return (
                      <>
                        <Show
                          when={origSt()}
                          fallback={<span>{train().origin || '—'}</span>}
                        >
                          {(st) => (
                            <button
                              type="button"
                              onClick={() => props.onSelectStation?.(st())}
                              class="text-left hover:underline hover:decoration-dotted underline-offset-4 transition hover:opacity-80"
                            >
                              {train().origin}
                            </button>
                          )}
                        </Show>
                        <span style={{ color: THEME.ui.textMuted }}>→</span>
                        <Show
                          when={destSt()}
                          fallback={<span>{train().destination || '—'}</span>}
                        >
                          {(st) => (
                            <button
                              type="button"
                              onClick={() => props.onSelectStation?.(st())}
                              class="text-left hover:underline hover:decoration-dotted underline-offset-4 transition hover:opacity-80"
                            >
                              {train().destination}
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
                        findStation(train().confirmed_sr70, train().confirmed_station);
                      return (
                        <Show
                          when={st()}
                          fallback={<span>{train().confirmed_station || '—'}</span>}
                        >
                          {(station) => (
                            <button
                              type="button"
                              onClick={() => props.onSelectStation?.(station())}
                              class="text-left hover:underline hover:decoration-dotted underline-offset-4 transition hover:opacity-80"
                            >
                              {train().confirmed_station}
                            </button>
                          )}
                        </Show>
                      );
                    })()}
                    <Show when={train().confirmed_sr70}>
                      <span
                        class="ml-1.5 font-mono text-xs font-normal"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        SR70:{train().confirmed_sr70}
                      </span>
                    </Show>
                  </div>
                  <Show
                    when={
                      train().next_station_note &&
                      train().next_station_note !== train().next_station
                    }
                  >
                    <div
                      class="mt-0.5 text-xs"
                      style={{ color: THEME.ui.textSecondary }}
                    >
                      {t('note')}: {train().next_station_note}
                    </div>
                  </Show>
                  <div
                    class="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs"
                    style={{ color: THEME.ui.textSecondary }}
                  >
                    <span>
                      {t('schedDep')}: {train().scheduled_dep || '—'}
                    </span>
                    <span>
                      {t('expDep')}: {train().expected_dep || '—'}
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
                        findStation(train().next_station_sr70, train().next_station);
                      return (
                        <Show
                          when={st()}
                          fallback={<span>{train().next_station || '—'}</span>}
                        >
                          {(station) => (
                            <button
                              type="button"
                              onClick={() => props.onSelectStation?.(station())}
                              class="text-left hover:underline hover:decoration-dotted underline-offset-4 transition hover:opacity-80"
                            >
                              {train().next_station}
                            </button>
                          )}
                        </Show>
                      );
                    })()}
                    <Show when={train().next_station_sr70}>
                      <span
                        class="ml-1.5 font-mono text-xs font-normal"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        SR70:{train().next_station_sr70}
                      </span>
                    </Show>
                  </div>
                  <div
                    class="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs"
                    style={{ color: THEME.ui.textSecondary }}
                  >
                    <span>
                      {t('schedArr')}: {train().scheduled_arr || '—'}
                    </span>
                    <span>
                      {t('expArr')}: {train().expected_arr || '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tracked Train Route & Stops (from TrainMapLib) */}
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

                  <Show
                    when={
                      props.trackedDetails?.[train().id]?.delay_min !== null &&
                      props.trackedDetails?.[train().id]?.delay_min !== undefined
                    }
                  >
                    {(() => {
                      const predDelay = () =>
                        props.trackedDetails![train().id]!.delay_min!;
                      return (
                        <span
                          class="rounded-md px-2 py-0.5 font-mono text-xs font-semibold"
                          style={{
                            ...getDelayBadgeStyle(predDelay()),
                          }}
                        >
                            {t('predictedDelay')}: {predDelay()} min
                          </span>
                      );
                    })()}
                  </Show>
                </div>

                  {(() => {
                      const detail = () => props.trackedDetails?.[train().id];
                      const activeDelayMin = () =>
                        detail()?.delay_min ?? train().delay_min ?? 0;
                      return (
                        <Show
                          when={detail()}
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
                              <Show when={d().error}>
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
                                      const baseMs = () =>
                                        stop.departure_ms ?? stop.arrival_ms;
                                      const delayedMs = () => {
                                        const b = baseMs();
                                        const dm = activeDelayMin();
                                        return b !== null && dm !== 0
                                          ? b + dm * 60_000
                                          : null;
                                      };

                                      const stopStation = () =>
                                        findStation(null, stop.name);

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
                                              fallback={
                                                <span>{formatTimeMs(baseMs())}</span>
                                              }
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
                      );
                    })()}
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
                  <div style={{ color: THEME.ui.textMuted }}>
                    {t('coordinates')}
                  </div>
                  <div
                    class="mt-0.5 font-mono"
                    style={{ color: THEME.ui.textPrimary }}
                  >
                    {train().lat.toFixed(4)}°, {train().lon.toFixed(4)}°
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
                  <div
                    class="mt-0.5 font-mono"
                    style={{ color: THEME.ui.textPrimary }}
                  >
                    {train().azimuth !== null
                      ? `${Math.round(train().azimuth!)}°`
                      : t('notAvailable')}
                  </div>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2 pt-1">
                <span
                  title={train().id}
                  class="min-w-0 truncate font-mono text-[11px]"
                  style={{ color: THEME.ui.textMuted }}
                >
                  ID: {train().id}
                </span>
                <button
                  type="button"
                  onClick={() => copyJson(train())}
                  class="theme-hover-text theme-hover-surface flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition"
                  style={{
                    'border-color': THEME.ui.border,
                    'background-color': THEME.ui.bgPrimary,
                    color: THEME.ui.textSecondary,
                  }}
                >
                  <Show when={copied()} fallback={<Copy size={11} />}>
                    <Check size={11} style={{ color: THEME.trains.regional }} />
                  </Show>
                  <span>{copied() ? t('copied') : t('copyJson')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>
    </aside>
  );
}

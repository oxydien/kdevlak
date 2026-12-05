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
import { formatTrainTitle, getTrainColor, type Train } from '../types/train';

export interface TrainSidebarProps {
  trains: Train[];
  selectedTrain: Train | null;
  selectedStation?: Station | null;
  onSelectTrain: (train: Train | null) => void;
  onSelectStation?: (station: Station | null) => void;
  onFocusTrain: (train: Train) => void;
  onFocusStation?: (station: Station) => void;
  onCollapse?: () => void;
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
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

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
                      <button
                        type="button"
                        onClick={() => {
                          props.onSelectTrain(train);
                          props.onFocusTrain(train);
                        }}
                        class="theme-hover-surface flex w-full items-start border-(--ui-border) justify-between gap-3 px-4 py-3.5 text-left transition"
                      >
                        <div class="min-w-0 flex-1">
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
                        </div>

                        <div class="shrink-0 text-right">
                          <span
                            class="inline-block rounded px-1.5 py-0.5 font-mono text-xs font-medium"
                            style={getDelayBadgeStyle(train.delay_min)}
                          >
                            {train.delay_text || `${train.delay_min} min`}
                          </span>
                        </div>
                      </button>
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
                  class="flex shrink-0 items-start justify-between gap-2 border-b px-4 py-3.5"
                  style={{ 'border-color': THEME.ui.border }}
                >
                  <div class="min-w-0">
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
                    </div>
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
                    <button
                      type="button"
                      onClick={() => props.onSelectStation?.(null)}
                      aria-label={t('close')}
                      class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center justify-center rounded-lg transition"
                      style={{ color: THEME.ui.textSecondary }}
                    >
                      <X size={15} />
                    </button>
                    <Show when={props.onCollapse}>
                      <button
                        type="button"
                        onClick={() => props.onCollapse?.()}
                        class="theme-hover-text theme-hover-surface hidden h-8 w-7 items-center justify-center rounded-lg transition lg:flex"
                        style={{ color: THEME.ui.textSecondary }}
                        title={t('collapsePanel')}
                        aria-label={t('collapsePanel')}
                      >
                        <PanelRightCloseIcon />
                      </button>
                    </Show>
                  </div>
                </div>

                <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-sm">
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

                  {/* Time-tables (Work in Progress) */}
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
                      <span
                        class="rounded px-2 py-0.5 text-[10px] font-semibold uppercase"
                        style={{
                          'background-color': `${THEME.ui.accent}26`,
                          color: THEME.ui.accent,
                        }}
                      >
                        {t('workInProgress')}
                      </span>
                    </div>
                    <p
                      class="mt-2 text-xs leading-relaxed"
                      style={{ color: THEME.ui.textMuted }}
                    >
                      {t('timetablesWipDesc')}
                    </p>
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
                <button
                  type="button"
                  onClick={() => props.onSelectTrain(null)}
                  aria-label={t('close')}
                  class="theme-hover-text theme-hover-surface flex h-8 w-8 items-center justify-center rounded-lg transition"
                  style={{ color: THEME.ui.textSecondary }}
                >
                  <X size={15} />
                </button>
                <Show when={props.onCollapse}>
                  <button
                    type="button"
                    onClick={() => props.onCollapse?.()}
                    class="theme-hover-text theme-hover-surface hidden h-8 w-7 items-center justify-center rounded-lg transition lg:flex"
                    style={{ color: THEME.ui.textSecondary }}
                    title={t('collapsePanel')}
                    aria-label={t('collapsePanel')}
                  >
                    <PanelRightCloseIcon />
                  </button>
                </Show>
              </div>
            </div>

            <div class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-sm">
              {/* Delay & Route Summary */}
              <div
                class="rounded-xl border p-3.5"
                style={{
                  'background-color': THEME.ui.bgPrimary,
                  'border-color': THEME.ui.border,
                }}
              >
                <div class="flex items-center justify-between">
                  <span
                    class="text-xs font-medium uppercase"
                    style={{ color: THEME.ui.textSecondary }}
                  >
                    {t('route')}
                  </span>
                  <span
                    class="rounded-md px-2 py-0.5 font-mono text-xs font-semibold"
                    style={getDelayBadgeStyle(train().delay_min)}
                  >
                    {t('delay')}: {train().delay_text || `${train().delay_min} min`}
                  </span>
                </div>
                <div
                  class="mt-2 flex items-center gap-2 text-sm font-semibold"
                  style={{ color: THEME.ui.textPrimary }}
                >
                  <span>{train().origin || '—'}</span>
                  <span style={{ color: THEME.ui.textMuted }}>→</span>
                  <span>{train().destination || '—'}</span>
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
                    {train().confirmed_station || '—'}
                    <Show when={train().confirmed_sr70}>
                      <span
                        class="ml-1.5 font-mono text-xs font-normal"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        SR70:{train().confirmed_sr70}
                      </span>
                    </Show>
                  </div>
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
                    {train().next_station || '—'}
                    <Show when={train().next_station_sr70}>
                      <span
                        class="ml-1.5 font-mono text-xs font-normal"
                        style={{ color: THEME.ui.textMuted }}
                      >
                        SR70:{train().next_station_sr70}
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
                      {t('schedArr')}: {train().scheduled_arr || '—'}
                    </span>
                    <span>
                      {t('expArr')}: {train().expected_arr || '—'}
                    </span>
                  </div>
                </div>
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

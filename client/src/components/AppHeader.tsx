import { List, Map as MapIcon, X } from '@lucide/solid';
import { For, Show, createMemo } from 'solid-js';
import { THEME } from '../config/theme';
import {
  AVAILABLE_LOCALES,
  getLocale,
  setLocale,
  t,
  type TranslationDict,
} from '../i18n';
import type { ConnectionState, TrainFilter } from '../types/train';

const FILTERS: { id: TrainFilter; labelKey: keyof TranslationDict }[] = [
  { id: 'all', labelKey: 'filterAll' },
  { id: 'express', labelKey: 'filterExpress' },
  { id: 'fast', labelKey: 'filterFast' },
  { id: 'regional', labelKey: 'filterRegional' },
  { id: 'delayed', labelKey: 'filterDelayed' },
  { id: 'special', labelKey: 'filterSpecial' },
];

export interface AppHeaderProps {
  status: ConnectionState;
  timestamp: string;
  lastMessageSeq: number;
  flashing: boolean;
  mobileView: 'map' | 'list';
  onChangeMobileView: (view: 'map' | 'list') => void;
  search: string;
  onSearchChange: (val: string) => void;
  filter: TrainFilter;
  onFilterChange: (filter: TrainFilter) => void;
}

export function AppHeader(props: AppHeaderProps) {
  const statusColor = createMemo(() => {
    switch (props.status) {
      case 'connected':
        return THEME.trains.regional;
      case 'connecting':
      case 'reconnecting':
        return THEME.trains.delayModerate;
      default:
        return THEME.trains.delayHeavy;
    }
  });

  const isStatusPulsing = createMemo(
    () => props.status === 'connecting' || props.status === 'reconnecting',
  );

  const statusLabel = createMemo(() => {
    switch (props.status) {
      case 'connected':
        return t('statusLive');
      case 'connecting':
        return t('statusConnecting');
      case 'reconnecting':
        return t('statusReconnecting');
      default:
        return t('statusDisconnected');
    }
  });

  return (
    <header
      class="flex w-full min-w-0 flex-col gap-2 border-b p-2 sm:px-4 sm:py-2.5 lg:flex-row lg:items-center lg:justify-between"
      style={{
        'background-color': THEME.ui.bgSurface,
        'border-color': THEME.ui.border,
      }}
    >
      {/* Row 1: Brand, status, mobile view toggle & language switcher */}
      <div class="flex min-w-0 items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-1 sm:gap-3">
          <img src="/icon.svg" alt="" class="h-5 w-5 shrink-0" />
          <h1
            class="hidden truncate text-base leading-3 font-bold tracking-tight sm:block"
            style={{ color: THEME.ui.textPrimary }}
          >
            {t('appTitle')}
            <br />
            <span
              class="text-[0.5rem] font-medium tracking-widest"
              style={{ color: THEME.ui.textMuted }}
            >
              www.kdevlak.cz
            </span>
          </h1>
          <div
            class="flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors duration-300"
            style={
              props.flashing
                ? {
                    'background-color': `${THEME.trains.regional}26`,
                    'border-color': `${THEME.trains.regional}99`,
                    color: THEME.trains.regional,
                  }
                : {
                    'background-color': THEME.ui.bgPrimary,
                    'border-color': THEME.ui.border,
                    color: THEME.ui.textPrimary,
                  }
            }
          >
            <span
              class={[
                'live-conic-ring relative flex h-3.5 w-3.5 items-center justify-center rounded-full',
                props.status === 'connected'
                  ? props.lastMessageSeq % 2 === 0
                    ? 'live-conic-anim-a'
                    : 'live-conic-anim-b'
                  : '',
              ]}
              style={{ '--live-ring-color': statusColor() }}
            >
              <Show when={props.flashing}>
                <span
                  class="absolute inline-flex h-full w-full animate-ping rounded-full opacity-85"
                  style={{ 'background-color': THEME.trains.regional }}
                />
              </Show>
              <span
                class={[
                  'relative inline-flex h-1.5 w-1.5 rounded-full',
                  isStatusPulsing() ? 'animate-pulse' : '',
                ]}
                style={{ 'background-color': statusColor() }}
              />
            </span>
            <span>{statusLabel()}</span>
          </div>
          <Show when={props.timestamp}>
            <div class="hidden flex-col xl:flex">
              <span
                class="font-mono text-[0.5rem]"
                style={{ color: THEME.ui.textSecondary }}
              >
                {t('lastUpdateAt')}
              </span>
              <span
                class="font-mono text-[0.5rem]"
                style={{ color: THEME.ui.textSecondary }}
              >
                {props.timestamp}
              </span>
            </div>
          </Show>
        </div>

        <div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Mobile Map / List toggle */}
          <div
            class="flex items-center rounded-lg border p-0.5 lg:hidden"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
            }}
          >
            <button
              type="button"
              onClick={() => props.onChangeMobileView('map')}
              class="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition"
              style={
                props.mobileView === 'map'
                  ? {
                      'background-color': `${THEME.ui.accent}33`,
                      color: THEME.ui.accent,
                    }
                  : { color: THEME.ui.textSecondary }
              }
            >
              <MapIcon size={12} />
              <span>{t('viewMap')}</span>
            </button>
            <button
              type="button"
              onClick={() => props.onChangeMobileView('list')}
              class="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition"
              style={
                props.mobileView === 'list'
                  ? {
                      'background-color': `${THEME.ui.accent}33`,
                      color: THEME.ui.accent,
                    }
                  : { color: THEME.ui.textSecondary }
              }
            >
              <List size={12} />
              <span>{t('viewList')}</span>
            </button>
          </div>

          {/* Language Switcher */}
          <div
            class="flex items-center rounded-lg border p-0.5"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
            }}
          >
            <For each={AVAILABLE_LOCALES}>
              {(loc) => (
                <button
                  type="button"
                  onClick={() => setLocale(loc.id)}
                  class="theme-hover-text rounded-md px-1.5 py-1 text-[11px] font-semibold transition sm:px-2"
                  style={
                    getLocale() === loc.id
                      ? {
                          'background-color': `${THEME.ui.accent}33`,
                          color: THEME.ui.accent,
                        }
                      : { color: THEME.ui.textSecondary }
                  }
                >
                  {loc.label}
                </button>
              )}
            </For>
          </div>
        </div>
      </div>

      {/* Row 2 (mobile) / Right side (desktop): Search & Filters */}
      <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div class="relative w-full min-w-0 sm:w-52">
          <input
            type="text"
            value={props.search}
            onInput={(e) => props.onSearchChange(e.currentTarget.value)}
            placeholder={t('searchPlaceholder')}
            class="theme-input w-full min-w-0 rounded-lg border py-1.5 pr-7 pl-3 text-xs focus:outline-none"
            style={{
              'background-color': THEME.ui.bgPrimary,
              'border-color': THEME.ui.border,
              color: THEME.ui.textPrimary,
            }}
          />
          <Show when={props.search.length > 0}>
            <button
              type="button"
              onClick={() => props.onSearchChange('')}
              aria-label={t('clearSearch')}
              title={t('clearSearch')}
              class="theme-hover-text absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded transition"
              style={{ color: THEME.ui.textMuted }}
            >
              <X size={13} />
            </button>
          </Show>
        </div>

        <div
          class="flex w-full min-w-0 items-center gap-1 overflow-x-auto rounded-lg border p-0.5 sm:w-auto"
          style={{
            'background-color': THEME.ui.bgPrimary,
            'border-color': THEME.ui.border,
          }}
        >
          <For each={FILTERS}>
            {(item) => (
              <button
                type="button"
                onClick={() => props.onFilterChange(item.id)}
                class="theme-hover-text shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition"
                style={
                  props.filter === item.id
                    ? {
                        'background-color': `${THEME.ui.accent}33`,
                        color: THEME.ui.accent,
                      }
                    : { color: THEME.ui.textSecondary }
                }
              >
                {t(item.labelKey)}
              </button>
            )}
          </For>
        </div>
      </div>
    </header>
  );
}

import { Building2, PanelRightCloseIcon } from '@lucide/solid';
import { For, Show } from 'solid-js';
import { THEME } from '../../config/theme';
import { t } from '../../i18n';
import type { Station } from '../../types/station';
import { formatTrainTitle, getTrainColor, type Train } from '../../types/train';
import { getDelayBadgeStyle } from './sidebarUtils';

export interface SidebarListProps {
  trains: Train[];
  matchingStations?: Station[];
  onSelectTrain: (train: Train | null) => void;
  onSelectStation?: (station: Station | null) => void;
  onFocusTrain: (train: Train) => void;
  onFocusStation?: (station: Station) => void;
  onCollapse?: () => void;
}

export function SidebarList(props: SidebarListProps) {
  return (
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
  );
}

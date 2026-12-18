import { List, Map as MapIcon, PanelRightOpenIcon, X } from '@lucide/solid';
import { Title } from '@solidjs/meta';
import { For, Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js';
import { IntroModal } from '../components/IntroModal';
import { TrainMap } from '../components/TrainMap';
import { TrainSidebar } from '../components/TrainSidebar';
import { THEME } from '../config/theme';
import { AVAILABLE_LOCALES, getLocale, setLocale, t, type TranslationDict } from '../i18n';
import { createTrainSocket } from '../services/trainSocket';
import type { Station } from '../types/station';
import {
  getTrainCategory,
  type Train,
  type TrainFilter,
} from '../types/train';

const INTRO_STORAGE_KEY = 'kdevlak.intro_dismissed';

const FILTERS: { id: TrainFilter; labelKey: keyof TranslationDict }[] = [
  { id: 'all', labelKey: 'filterAll' },
  { id: 'express', labelKey: 'filterExpress' },
  { id: 'fast', labelKey: 'filterFast' },
  { id: 'regional', labelKey: 'filterRegional' },
  { id: 'delayed', labelKey: 'filterDelayed' },
  { id: 'special', labelKey: 'filterSpecial' },
];

export default function Home() {
  const {
    state: socket,
    send: sendWs,
    requestMapQuality,
    requestTrainPath,
    trackTrain,
    untrackTrain,
    openStation,
    closeStation,
  } = createTrainSocket();

  const [search, setSearch] = createSignal('');
  const [filter, setFilter] = createSignal<TrainFilter>('all');
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [selectedStationSr70, setSelectedStationSr70] = createSignal<string | null>(null);
  const [mobileView, setMobileView] = createSignal<'map' | 'list'>('map');
  const [sidebarOpen, setSidebarOpen] = createSignal(true);
  const [showStations, setShowStations] = createSignal(true);
  const [flashing, setFlashing] = createSignal(false);
  const [aboutOpen, setAboutOpen] = createSignal(false);
  const [focusRequest, setFocusRequest] = createSignal<{
    lat: number;
    lon: number;
    seq: number;
  } | null>(null);
  let focusSeq = 0;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  const dismissAbout = () => {
    setAboutOpen(false);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
    }
  };

  // Stations are pushed initially over WebSocket; refresh once per hour via WS request
  onSettled(() => {
    if (typeof window !== 'undefined' && !window.localStorage.getItem(INTRO_STORAGE_KEY)) {
      setAboutOpen(true);
    }

    const timer = setInterval(() => {
      sendWs({ type: 'get_stations' });
    }, 3_600_000);
    return () => {
      clearInterval(timer);
    };
  });

  // Flash Live indicator whenever a new snapshot arrives
  createEffect(
    () => socket.lastMessageSeq,
    (seq) => {
      if (seq <= 0) return;
      setFlashing(true);
      if (flashTimer) clearTimeout(flashTimer);
      flashTimer = setTimeout(() => setFlashing(false), 650);
    },
  );

  const filteredTrains = createMemo(() => {
    const q = search().trim().toLowerCase();
    const activeFilter = filter();

    return socket.trains.filter((tItem) => {
      if (activeFilter === 'express' && getTrainCategory(tItem.train_type) !== 'express') {
        return false;
      }
      if (activeFilter === 'fast' && getTrainCategory(tItem.train_type) !== 'fast') {
        return false;
      }
      if (activeFilter === 'regional' && getTrainCategory(tItem.train_type) !== 'regional') {
        return false;
      }
      if (activeFilter === 'delayed' && tItem.delay_min < 5) {
        return false;
      }
      if (activeFilter === 'special' && tItem.flags === 0 && tItem.diversion === 0) {
        return false;
      }

      if (!q) return true;
      const hay =
        `${tItem.train_type} ${tItem.train_number} ${tItem.train_name} ${tItem.origin} ${tItem.destination} ${tItem.confirmed_station} ${tItem.next_station} ${tItem.carrier}`.toLowerCase();
      return hay.includes(q);
    });
  });

  const matchingStations = createMemo(() => {
    const q = search().trim().toLowerCase();
    if (!q) return [];
    return socket.stations
      .filter(
        (st) =>
          st.name.toLowerCase().includes(q) || st.sr70.toLowerCase().includes(q),
      )
      .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
      .slice(0, 25);
  });

  const selectedTrain = createMemo(() => {
    const id = selectedId();
    if (!id) return null;
    return socket.trains.find((tItem) => tItem.id === id) ?? null;
  });

  const selectedStation = createMemo(() => {
    const sr70 = selectedStationSr70();
    if (!sr70) return null;
    return socket.stations.find((st) => st.sr70 === sr70) ?? null;
  });

  const handleSelectTrain = (train: Train | null) => {
    const prevTrainId = selectedId();
    if (prevTrainId && prevTrainId !== train?.id) {
      untrackTrain(prevTrainId);
    }
    setSelectedId(train ? train.id : null);
    if (train) {
      const prevSr70 = selectedStationSr70();
      if (prevSr70) closeStation(prevSr70);
      setSelectedStationSr70(null);
      setSidebarOpen(true);
      trackTrain(train);
      requestTrainPath(train);
    }
  };

  const handleSelectStation = (station: Station | null) => {
    const prevSr70 = selectedStationSr70();
    if (prevSr70 && prevSr70 !== station?.sr70) {
      closeStation(prevSr70);
    }
    setSelectedStationSr70(station ? station.sr70 : null);
    if (station) {
      const prevTrainId = selectedId();
      if (prevTrainId) untrackTrain(prevTrainId);
      setSelectedId(null);
      setSidebarOpen(true);
      openStation(station);
    }
  };

  const handleFocusCoords = (lat: number, lon: number) => {
    focusSeq += 1;
    setFocusRequest({ lat, lon, seq: focusSeq });
    setMobileView('map');
  };

  const handleFocusTrain = (train: Train) => handleFocusCoords(train.lat, train.lon);
  const handleFocusStation = (station: Station) =>
    handleFocusCoords(station.lat, station.lon);

  const statusColor = createMemo(() => {
    switch (socket.status) {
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
    () => socket.status === 'connecting' || socket.status === 'reconnecting',
  );

  const statusLabel = createMemo(() => {
    switch (socket.status) {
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
    <div
      class="flex h-dvh w-full max-w-full flex-col overflow-hidden"
      style={{
        'background-color': THEME.ui.bgPrimary,
        color: THEME.ui.textPrimary,
      }}
    >
      <Title>{t('pageTitle')}</Title>

      {/* Top Control Bar */}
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
                flashing()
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
                  socket.status === 'connected'
                    ? socket.lastMessageSeq % 2 === 0
                      ? 'live-conic-anim-a'
                      : 'live-conic-anim-b'
                    : '',
                ]}
                style={{ '--live-ring-color': statusColor() }}
              >
                <Show when={flashing()}>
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
            <Show when={socket.timestamp}>
              <div class="hidden flex-col xl:flex">
                <span
                  class="font-mono text-[0.5rem]"
                  style={{ color: THEME.ui.textSecondary }}
                >
                  {t("lastUpdateAt")}
                </span>
                <span
                  class="font-mono text-[0.5rem]"
                  style={{ color: THEME.ui.textSecondary }}
                >
                  {socket.timestamp}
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
                onClick={() => setMobileView('map')}
                class="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition"
                style={
                  mobileView() === 'map'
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
                onClick={() => {
                  setSelectedId(null);
                  setSelectedStationSr70(null);
                  setMobileView('list');
                }}
                class="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition"
                style={
                  mobileView() === 'list'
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
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
              placeholder={t('searchPlaceholder')}
              class="theme-input w-full min-w-0 rounded-lg border py-1.5 pr-7 pl-3 text-xs focus:outline-none"
              style={{
                'background-color': THEME.ui.bgPrimary,
                'border-color': THEME.ui.border,
                color: THEME.ui.textPrimary,
              }}
            />
            <Show when={search().length > 0}>
              <button
                type="button"
                onClick={() => setSearch('')}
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
                  onClick={() => setFilter(item.id)}
                  class="theme-hover-text shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition"
                  style={
                    filter() === item.id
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

      <Show when={socket.error}>
        {(err) => (
          <div
            class="border-b px-4 py-1.5 text-xs"
            style={{
              'border-color': `${THEME.trains.delayHeavy}66`,
              'background-color': `${THEME.trains.delayHeavy}26`,
              color: THEME.ui.textPrimary,
            }}
          >
            {err()}
          </div>
        )}
      </Show>

      {/* Main Content */}
      <main class="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Map Container (always mounted on desktop; shown on mobile when mobileView === 'map') */}
        <div
          class={[
            'relative min-h-0 flex-1',
            mobileView() === 'map' ? 'block' : 'hidden lg:block',
          ]}
        >
          <TrainMap
            trains={filteredTrains()}
            stations={socket.stations}
            mapGeometry={socket.mapGeometry}
            mapGeometries={socket.mapGeometries}
            onRequestMapQuality={requestMapQuality}
            showStations={showStations()}
            onToggleStations={() => setShowStations((v) => !v)}
            selectedId={selectedId()}
            selectedStationSr70={selectedStationSr70()}
            trackedIds={socket.trackedIds}
            trackedDetails={socket.trackedDetails}
            trainPaths={socket.trainPaths}
            focusRequest={focusRequest()}
            onSelectTrain={handleSelectTrain}
            onSelectStation={handleSelectStation}
            onOpenAbout={() => setAboutOpen(true)}
          />

          {/* Desktop button to reopen collapsed sidebar */}
          <Show when={!sidebarOpen()}>
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              class="theme-hover-surface absolute right-4 bottom-16 z-10 hidden items-center gap-1.5 rounded-xl border p-2 text-xs font-semibold shadow-xl backdrop-blur transition lg:flex"
              style={{
                'background-color': `${THEME.ui.bgSurface}e6`,
                'border-color': THEME.ui.border,
                color: THEME.ui.textPrimary,
              }}
            >
              <span>
                <PanelRightOpenIcon />
              </span>
            </button>
          </Show>
        </div>

        {/* Desktop Collapsible Sidebar */}
        <Show when={sidebarOpen()}>
          <div class="hidden lg:flex lg:h-full lg:min-h-0">
            <TrainSidebar
              trains={filteredTrains()}
              stations={socket.stations}
              matchingStations={matchingStations()}
              selectedTrain={selectedTrain()}
              selectedStation={selectedStation()}
              trackedIds={socket.trackedIds}
              trackedDetails={socket.trackedDetails}
              stationBoards={socket.stationBoards}
              onSelectTrain={handleSelectTrain}
              onSelectStation={handleSelectStation}
              onFocusTrain={handleFocusTrain}
              onFocusStation={handleFocusStation}
              onCollapse={() => setSidebarOpen(false)}
            />
          </div>
        </Show>

        {/* Mobile List View */}
        <Show when={mobileView() === 'list'}>
          <div class="flex min-h-0 flex-1 flex-col lg:hidden">
            <TrainSidebar
              trains={filteredTrains()}
              stations={socket.stations}
              matchingStations={matchingStations()}
              selectedTrain={selectedTrain()}
              selectedStation={selectedStation()}
              trackedIds={socket.trackedIds}
              trackedDetails={socket.trackedDetails}
              stationBoards={socket.stationBoards}
              onSelectTrain={handleSelectTrain}
              onSelectStation={handleSelectStation}
              onFocusTrain={handleFocusTrain}
              onFocusStation={handleFocusStation}
            />
          </div>
        </Show>

        {/* Mobile Selected Train/Station Bottom Sheet (over Map) */}
        <Show
          when={
            mobileView() === 'map' &&
            (selectedTrain() !== null || selectedStation() !== null)
          }
        >
          <div class="absolute right-0 bottom-0 left-0 z-20 flex max-h-[55dvh] flex-col overflow-hidden shadow-2xl lg:hidden">
            <TrainSidebar
              trains={filteredTrains()}
              stations={socket.stations}
              matchingStations={matchingStations()}
              selectedTrain={selectedTrain()}
              selectedStation={selectedStation()}
              trackedIds={socket.trackedIds}
              trackedDetails={socket.trackedDetails}
              stationBoards={socket.stationBoards}
              onSelectTrain={handleSelectTrain}
              onSelectStation={handleSelectStation}
              onFocusTrain={handleFocusTrain}
              onFocusStation={handleFocusStation}
            />
          </div>
        </Show>
      </main>

      <IntroModal open={aboutOpen()} onClose={dismissAbout} />
    </div>
  );
}

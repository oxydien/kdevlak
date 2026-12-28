import { Title } from '@solidjs/meta';
import { Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js';
import { AppHeader } from '../components/AppHeader';
import { IntroModal } from '../components/IntroModal';
import { MapViewport } from '../components/MapViewport';
import { THEME } from '../config/theme';
import { t } from '../i18n';
import { createTrainSocket } from '../services/trainSocket';
import type { Station } from '../types/station';
import {
  getTrainCategory,
  type Train,
  type TrainFilter,
} from '../types/train';
import {CircleAlertIcon} from "@lucide/solid";

const INTRO_STORAGE_KEY = 'kdevlak.intro_dismissed';
const SHOW_STATIONS_STORAGE_KEY = 'kdevlak.layer.show_stations';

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

  onSettled(() => {
    if (typeof window !== 'undefined') {
      if (!window.localStorage.getItem(INTRO_STORAGE_KEY)) {
        setAboutOpen(true);
      }
      const savedShowStations = window.localStorage.getItem(SHOW_STATIONS_STORAGE_KEY);
      if (savedShowStations === '0' || savedShowStations === 'false') {
        setShowStations(false);
      }
    }

    const timer = setInterval(() => {
      sendWs({ type: 'get_stations' });
    }, 3_600_000);
    return () => clearInterval(timer);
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

  const handleMobileViewChange = (view: 'map' | 'list') => {
    if (view === 'list') {
      const prevTrainId = selectedId();
      if (prevTrainId) untrackTrain(prevTrainId);
      const prevSr70 = selectedStationSr70();
      if (prevSr70) closeStation(prevSr70);
      setSelectedId(null);
      setSelectedStationSr70(null);
    }
    setMobileView(view);
  };

  return (
    <div
      class="flex h-dvh w-full max-w-full flex-col overflow-hidden"
      style={{
        'background-color': THEME.ui.bgPrimary,
        color: THEME.ui.textPrimary,
      }}
    >
      <Title>{t('pageTitle')}</Title>

      <AppHeader
        status={socket.status}
        timestamp={socket.timestamp}
        lastMessageSeq={socket.lastMessageSeq}
        flashing={flashing()}
        mobileView={mobileView()}
        onChangeMobileView={handleMobileViewChange}
        search={search()}
        onSearchChange={setSearch}
        filter={filter()}
        onFilterChange={setFilter}
      />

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
            <CircleAlertIcon class="inline"/>&nbsp;{err()}
          </div>
        )}
      </Show>

      <MapViewport
        trains={filteredTrains()}
        stations={socket.stations}
        matchingStations={matchingStations()}
        mapGeometry={socket.mapGeometry}
        mapGeometries={socket.mapGeometries}
        onRequestMapQuality={requestMapQuality}
        showStations={showStations()}
        onToggleStations={() => {
          const next = !showStations();
          setShowStations(next);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(SHOW_STATIONS_STORAGE_KEY, next ? '1' : '0');
          }
        }}
        selectedId={selectedId()}
        selectedTrain={selectedTrain()}
        selectedStationSr70={selectedStationSr70()}
        selectedStation={selectedStation()}
        trackedIds={socket.trackedIds}
        trackedDetails={socket.trackedDetails}
        trainPaths={socket.trainPaths}
        stationBoards={socket.stationBoards}
        focusRequest={focusRequest()}
        mobileView={mobileView()}
        sidebarOpen={sidebarOpen()}
        onSetSidebarOpen={setSidebarOpen}
        onSelectTrain={handleSelectTrain}
        onSelectStation={handleSelectStation}
        onFocusTrain={handleFocusTrain}
        onFocusStation={handleFocusStation}
        onOpenAbout={() => setAboutOpen(true)}
      />

      <IntroModal open={aboutOpen()} onClose={dismissAbout} />
    </div>
  );
}

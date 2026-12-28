import { PanelRightOpenIcon } from '@lucide/solid';
import { Show } from 'solid-js';
import { THEME } from '../config/theme';
import type { MapQuality, MapVectorData } from '../types/map';
import type { Station } from '../types/station';
import type {
  StationBoardData,
  TrackedTrainDetail,
  TrainPathData,
} from '../types/tracking';
import type { Train } from '../types/train';
import { TrainMap } from './TrainMap';
import { TrainSidebar } from './TrainSidebar';

export interface MapViewportProps {
  trains: Train[];
  stations: Station[];
  matchingStations: Station[];
  mapGeometry: MapVectorData | null;
  mapGeometries: Partial<Record<MapQuality, MapVectorData>>;
  onRequestMapQuality: (quality: MapQuality) => void;
  showStations: boolean;
  onToggleStations: () => void;
  selectedId: string | null;
  selectedTrain: Train | null;
  selectedStationSr70: string | null;
  selectedStation: Station | null;
  trackedIds: string[];
  trackedDetails: Record<string, TrackedTrainDetail>;
  trainPaths: Record<string, TrainPathData>;
  stationBoards: Record<string, StationBoardData>;
  focusRequest: { lat: number; lon: number; seq: number } | null;
  mobileView: 'map' | 'list';
  sidebarOpen: boolean;
  onSetSidebarOpen: (open: boolean) => void;
  onSelectTrain: (train: Train | null) => void;
  onSelectStation: (station: Station | null) => void;
  onFocusTrain: (train: Train) => void;
  onFocusStation: (station: Station) => void;
  onOpenAbout: () => void;
}

export function MapViewport(props: MapViewportProps) {
  return (
    <main class="relative flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* Map Container (always mounted on desktop; shown on mobile when mobileView === 'map') */}
      <div
        class={[
          'relative min-h-0 flex-1',
          props.mobileView === 'map' ? 'block' : 'hidden lg:block',
        ]}
      >
        <TrainMap
          trains={props.trains}
          stations={props.stations}
          mapGeometry={props.mapGeometry}
          mapGeometries={props.mapGeometries}
          onRequestMapQuality={props.onRequestMapQuality}
          showStations={props.showStations}
          onToggleStations={props.onToggleStations}
          selectedId={props.selectedId}
          selectedStationSr70={props.selectedStationSr70}
          trackedIds={props.trackedIds}
          trackedDetails={props.trackedDetails}
          trainPaths={props.trainPaths}
          focusRequest={props.focusRequest}
          onSelectTrain={props.onSelectTrain}
          onSelectStation={props.onSelectStation}
          onOpenAbout={props.onOpenAbout}
        />

        {/* Desktop button to reopen collapsed sidebar */}
        <Show when={!props.sidebarOpen}>
          <button
            type="button"
            onClick={() => props.onSetSidebarOpen(true)}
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
      <Show when={props.sidebarOpen}>
        <div class="hidden lg:flex lg:h-full lg:min-h-0">
          <TrainSidebar
            trains={props.trains}
            stations={props.stations}
            matchingStations={props.matchingStations}
            selectedTrain={props.selectedTrain}
            selectedStation={props.selectedStation}
            trackedIds={props.trackedIds}
            trackedDetails={props.trackedDetails}
            stationBoards={props.stationBoards}
            onSelectTrain={props.onSelectTrain}
            onSelectStation={props.onSelectStation}
            onFocusTrain={props.onFocusTrain}
            onFocusStation={props.onFocusStation}
            onCollapse={() => props.onSetSidebarOpen(false)}
          />
        </div>
      </Show>

      {/* Mobile List View */}
      <Show when={props.mobileView === 'list'}>
        <div class="flex min-h-0 flex-1 flex-col lg:hidden">
          <TrainSidebar
            trains={props.trains}
            stations={props.stations}
            matchingStations={props.matchingStations}
            selectedTrain={props.selectedTrain}
            selectedStation={props.selectedStation}
            trackedIds={props.trackedIds}
            trackedDetails={props.trackedDetails}
            stationBoards={props.stationBoards}
            onSelectTrain={props.onSelectTrain}
            onSelectStation={props.onSelectStation}
            onFocusTrain={props.onFocusTrain}
            onFocusStation={props.onFocusStation}
          />
        </div>
      </Show>

      {/* Mobile Selected Train/Station Bottom Sheet (over Map) */}
      <Show
        when={
          props.mobileView === 'map' &&
          (props.selectedTrain !== null || props.selectedStation !== null)
        }
      >
        <div class="absolute right-0 bottom-0 left-0 z-20 flex max-h-[55dvh] flex-col overflow-hidden shadow-2xl lg:hidden">
          <TrainSidebar
            trains={props.trains}
            stations={props.stations}
            matchingStations={props.matchingStations}
            selectedTrain={props.selectedTrain}
            selectedStation={props.selectedStation}
            trackedIds={props.trackedIds}
            trackedDetails={props.trackedDetails}
            stationBoards={props.stationBoards}
            onSelectTrain={props.onSelectTrain}
            onSelectStation={props.onSelectStation}
            onFocusTrain={props.onFocusTrain}
            onFocusStation={props.onFocusStation}
          />
        </div>
      </Show>
    </main>
  );
}

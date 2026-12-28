import { Show, createSignal } from 'solid-js';
import { THEME } from '../config/theme';
import type { Station } from '../types/station';
import type { StationBoardData, TrackedTrainDetail } from '../types/tracking';
import type { Train } from '../types/train';
import { SidebarList } from './sidebar/SidebarList';
import { StationDetailPanel } from './sidebar/StationDetailPanel';
import { TrainDetailPanel } from './sidebar/TrainDetailPanel';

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
              <SidebarList
                trains={props.trains}
                matchingStations={props.matchingStations}
                onSelectTrain={props.onSelectTrain}
                onSelectStation={props.onSelectStation}
                onFocusTrain={props.onFocusTrain}
                onFocusStation={props.onFocusStation}
                onCollapse={props.onCollapse}
              />
            }
          >
            {(station) => (
              <StationDetailPanel
                station={station()}
                trains={props.trains}
                board={props.stationBoards?.[station().sr70]}
                copied={copied()}
                onCopyJson={copyJson}
                onClose={() => props.onSelectStation?.(null)}
                onFocusStation={props.onFocusStation}
                onSelectTrain={props.onSelectTrain}
                onFocusTrain={props.onFocusTrain}
              />
            )}
          </Show>
        }
      >
        {(train) => (
          <TrainDetailPanel
            train={train()}
            stations={props.stations ?? []}
            detail={props.trackedDetails?.[train().id]}
            copied={copied()}
            onCopyJson={copyJson}
            onClose={() => props.onSelectTrain(null)}
            onFocusTrain={props.onFocusTrain}
            onSelectStation={props.onSelectStation}
          />
        )}
      </Show>
    </aside>
  );
}

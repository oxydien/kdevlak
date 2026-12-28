import { THEME } from '../../config/theme';
import type { Station } from '../../types/station';
import type { Train } from '../../types/train';

export function formatTimeMs(ms: number | null): string {
  if (ms === null) return '—';
  const d = new Date(ms);
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

export function getDelayBadgeStyle(delayMin: number) {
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

export function findLiveTrain(
  trains: Train[],
  trainType: string,
  trainNumber: string,
): Train | undefined {
  const num = trainNumber.trim();
  const ty = trainType.trim().toLowerCase();
  return (
    trains.find(
      (tr) =>
        tr.train_number.trim() === num &&
        tr.train_type.trim().toLowerCase() === ty,
    ) ?? trains.find((tr) => tr.train_number.trim() === num)
  );
}

export function findStation(
  stations: Station[],
  sr70?: string | null,
  name?: string | null,
): Station | undefined {
  if (stations.length === 0) return undefined;
  const code = sr70?.trim();
  if (code) {
    const byCode = stations.find(
      (st) => st.sr70.trim() === code || st.sr70.trim().startsWith(code),
    );
    if (byCode) return byCode;
  }
  const norm = name?.trim().toLowerCase();
  if (norm) {
    return stations.find((st) => st.name.trim().toLowerCase() === norm);
  }
  return undefined;
}

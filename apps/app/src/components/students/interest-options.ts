import type { SymbolViewProps } from 'expo-symbols';
import { useTranslation } from 'react-i18next';

import type { ChipOption } from '@/components/ui/ChipMultiSelect';
import { INTEREST_IDS, type InterestId } from '@/features/students/students-api';

/** 16px line icon per interest (SF Symbols on iOS, Material Symbols elsewhere). */
const INTEREST_ICONS: Record<InterestId, SymbolViewProps['name']> = {
  soccer: { ios: 'soccerball', android: 'sports_soccer', web: 'sports_soccer' },
  animals: { ios: 'pawprint', android: 'pets', web: 'pets' },
  space: { ios: 'moon.stars', android: 'rocket_launch', web: 'rocket_launch' },
  dinosaurs: { ios: 'lizard', android: 'egg', web: 'egg' },
  music: { ios: 'music.note', android: 'music_note', web: 'music_note' },
  art: { ios: 'paintpalette', android: 'palette', web: 'palette' },
  'video-games': { ios: 'gamecontroller', android: 'sports_esports', web: 'sports_esports' },
  cooking: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  nature: { ios: 'leaf', android: 'forest', web: 'forest' },
  robots: { ios: 'cpu', android: 'robot', web: 'robot' },
  dance: { ios: 'figure.dance', android: 'sports_gymnastics', web: 'sports_gymnastics' },
  superheroes: { ios: 'bolt', android: 'domino_mask', web: 'domino_mask' },
};

/** The 12 interest chips in contract order, labelled from `interests.<id>.label`. */
export function useInterestOptions(): ChipOption<InterestId>[] {
  const { t } = useTranslation();
  return INTEREST_IDS.map((id) => ({
    value: id,
    label: t(`interests.${id}.label`),
    icon: INTEREST_ICONS[id],
  }));
}

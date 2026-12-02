// Student interest labels (M01-R05). Ids mirror `INTEREST_IDS` in packages/contracts (a test
// keeps them in sync). `label` is the picker text; `chip` is the short "con ..." form used on
// cover chips. The tutor prompts read the same text so the app and the tutor agree.
import { DEFAULT_LOCALE, type Locale } from './locales.ts';

export const INTEREST_LABEL_IDS = [
  'soccer',
  'animals',
  'space',
  'dinosaurs',
  'music',
  'art',
  'video-games',
  'cooking',
  'nature',
  'robots',
  'dance',
  'superheroes',
] as const;
export type InterestLabelId = (typeof INTEREST_LABEL_IDS)[number];

export interface InterestText {
  /** Picker label, e.g. "Fútbol". Key `interests.<id>.label`. */
  label: string;
  /** Chip label, e.g. "con fútbol". Key `interests.<id>.chip`. */
  chip: string;
}

const INTEREST_TEXT: Record<Locale, Record<InterestLabelId, InterestText>> = {
  'es-CR': {
    soccer: { label: 'Fútbol', chip: 'con fútbol' },
    animals: { label: 'Animales', chip: 'con animales' },
    space: { label: 'El espacio', chip: 'con el espacio' },
    dinosaurs: { label: 'Dinosaurios', chip: 'con dinosaurios' },
    music: { label: 'Música', chip: 'con música' },
    art: { label: 'Dibujo y arte', chip: 'con dibujo' },
    'video-games': { label: 'Videojuegos', chip: 'con videojuegos' },
    cooking: { label: 'Cocina', chip: 'con cocina' },
    nature: { label: 'Naturaleza (volcanes, selva, mar)', chip: 'con naturaleza' },
    robots: { label: 'Robots y tecnología', chip: 'con robots' },
    dance: { label: 'Baile', chip: 'con baile' },
    superheroes: { label: 'Superhéroes', chip: 'con superhéroes' },
  },
  en: {
    soccer: { label: 'Soccer', chip: 'with soccer' },
    animals: { label: 'Animals', chip: 'with animals' },
    space: { label: 'Space', chip: 'with space' },
    dinosaurs: { label: 'Dinosaurs', chip: 'with dinosaurs' },
    music: { label: 'Music', chip: 'with music' },
    art: { label: 'Drawing and art', chip: 'with drawing' },
    'video-games': { label: 'Video games', chip: 'with video games' },
    cooking: { label: 'Cooking', chip: 'with cooking' },
    nature: { label: 'Nature (volcanoes, rainforest, sea)', chip: 'with nature' },
    robots: { label: 'Robots and technology', chip: 'with robots' },
    dance: { label: 'Dance', chip: 'with dance' },
    superheroes: { label: 'Superheroes', chip: 'with superheroes' },
  },
};

/** Picker and chip text for an interest id (`interests.<id>.label` / `.chip`). */
export function interestText(id: InterestLabelId, locale: Locale = DEFAULT_LOCALE): InterestText {
  return INTEREST_TEXT[locale][id];
}

/** Flat key lookup: `interests.soccer.label` -> "Fútbol". Unknown keys return `undefined`. */
export function interestMessage(key: string, locale: Locale = DEFAULT_LOCALE): string | undefined {
  const m = /^interests\.([a-z-]+)\.(label|chip)$/.exec(key);
  if (m === null) return undefined;
  const [, id, field] = m;
  const text = (INTEREST_TEXT[locale] as Partial<Record<string, InterestText>>)[id ?? ''];
  return text === undefined ? undefined : text[field === 'chip' ? 'chip' : 'label'];
}

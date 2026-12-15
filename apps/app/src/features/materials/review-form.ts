import {
  ConfirmMaterialRequest,
  MAX_OBJECTIVES,
  MIN_OBJECTIVES,
  ObjectiveTitle,
  TopicTitle,
  type Material,
  type MaterialDetection,
  type TopicDetail,
} from '@tutoria/contracts';

/** Below this, a page is marked blurry even without an `ILLEGIBLE_PAGE` warning (M03-R12). */
export const BLURRY_LEGIBILITY = 0.5;

/**
 * One pillar in the review (M03-R11). `id` is an existing objective of the chosen topic: it can be
 * renamed but never removed, because the API never deletes objectives.
 */
export interface Pillar {
  key: string;
  title: string;
  id?: string;
  /** The title the existing objective had, to send only real renames. */
  original?: string;
  templateObjectiveId?: string;
}

/** "Tema nuevo" with its editable title, or an existing topic of the subject. Never preselected. */
export type TopicChoice = { kind: 'new' } | { kind: 'existing'; topicId: string };

/** The detected objectives, as new pillars for "Tema nuevo" (M03-R11). */
export function detectedPillars(detection: MaterialDetection | null): Pillar[] {
  return (detection?.objectives ?? []).slice(0, MAX_OBJECTIVES).map((objective, n) => ({
    key: `detected-${n}`,
    title: objective.title,
    ...(objective.templateObjectiveId
      ? { templateObjectiveId: objective.templateObjectiveId }
      : {}),
  }));
}

/** An existing topic's pillars, renamable but not removable (M03-R11, M03-AC05). */
export function topicPillars(topic: TopicDetail): Pillar[] {
  return [...topic.objectives]
    .sort((a, b) => a.position - b.position)
    .map((objective) => ({
      key: objective.id,
      id: objective.id,
      title: objective.title,
      original: objective.title,
    }));
}

/**
 * Detected objectives the existing topic does not have yet (same title, ignoring case and
 * spaces), offered as pillars to add.
 */
export function suggestedPillars(detection: MaterialDetection | null, pillars: Pillar[]): Pillar[] {
  const norm = (title: string) => title.trim().toLocaleLowerCase('es');
  const have = new Set(pillars.map((pillar) => norm(pillar.title)));
  const keys = new Set(pillars.map((pillar) => pillar.key));
  return detectedPillars(detection).filter(
    (pillar) => !have.has(norm(pillar.title)) && !keys.has(pillar.key),
  );
}

export const canAddPillar = (pillars: readonly Pillar[]): boolean =>
  pillars.length < MAX_OBJECTIVES;

export const canRemovePillar = (pillar: Pillar): boolean => pillar.id === undefined;

export const isPillarTitleValid = (title: string): boolean =>
  ObjectiveTitle.safeParse(title).success;

export const isTopicTitleValid = (title: string): boolean => TopicTitle.safeParse(title).success;

export const hasPillarCount = (pillars: readonly Pillar[]): boolean =>
  pillars.length >= MIN_OBJECTIVES && pillars.length <= MAX_OBJECTIVES;

export interface ReviewDraft {
  subjectId: string | null;
  choice: TopicChoice | null;
  newTitle: string;
  pillars: readonly Pillar[];
  /** The detection's template topic, kept only while the detected subject stays chosen. */
  templateTopicId?: string | null;
}

/**
 * The confirm body (BE-ING-05), or `null` while the review is not valid: a subject, a topic
 * choice, a valid title for a new topic, and 3-6 pillars with valid titles (M03-R10, R11).
 * "Tema nuevo" sends every pillar without ids; an existing topic sends only renames and additions.
 */
export function confirmRequest(draft: ReviewDraft): ConfirmMaterialRequest | null {
  const { subjectId, choice, pillars } = draft;
  if (!subjectId || !choice || !hasPillarCount(pillars)) return null;
  if (!pillars.every((pillar) => isPillarTitleValid(pillar.title))) return null;

  const objective = (pillar: Pillar) => ({
    title: pillar.title.trim(),
    ...(pillar.templateObjectiveId ? { templateObjectiveId: pillar.templateObjectiveId } : {}),
  });

  let body: ConfirmMaterialRequest;
  if (choice.kind === 'new') {
    if (!isTopicTitleValid(draft.newTitle)) return null;
    body = {
      subjectId,
      newTopic: {
        title: draft.newTitle.trim(),
        ...(draft.templateTopicId ? { templateTopicId: draft.templateTopicId } : {}),
      },
      objectives: pillars.map(objective),
    };
  } else {
    body = {
      subjectId,
      topicId: choice.topicId,
      objectives: pillars.flatMap((pillar) => {
        if (pillar.id === undefined) return [objective(pillar)];
        const title = pillar.title.trim();
        return title === pillar.original?.trim() ? [] : [{ id: pillar.id, title }];
      }),
    };
  }
  return ConfirmMaterialRequest.safeParse(body).success ? body : null;
}

/** Page numbers to mark as blurry (M03-R12, M03-AC06): legibility under 0.5. */
export function blurryPages(material: Pick<Material, 'detection' | 'pages'>): number[] {
  const legibility = new Map<number, number>();
  for (const page of material.detection?.pages ?? [])
    legibility.set(page.pageNumber, page.legibility);
  for (const page of material.pages) {
    if (page.legibility !== null) legibility.set(page.pageNumber, page.legibility);
  }
  return [...legibility]
    .filter(([, value]) => value < BLURRY_LEGIBILITY)
    .map(([pageNumber]) => pageNumber)
    .sort((a, b) => a - b);
}

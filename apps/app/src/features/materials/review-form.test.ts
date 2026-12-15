import { mockDetection, mockMaterial, mockTopicDetail } from '@/api/mocks/m3';

import {
  blurryPages,
  confirmRequest,
  detectedPillars,
  suggestedPillars,
  topicPillars,
  type ReviewDraft,
} from './review-form';

const SUBJECT = '6b2f0a4e-9c7d-4e8f-8a3b-1c2d3e4f5a07';
const TEMPLATE = 'e3a8c1f0-7b6d-4e2a-9c1b-0d2e3f4a5b6c';

const draft = (overrides: Partial<ReviewDraft> = {}): ReviewDraft => ({
  subjectId: SUBJECT,
  choice: { kind: 'new' },
  newTitle: 'Fracciones',
  pillars: detectedPillars(mockDetection()),
  ...overrides,
});

describe('M03-R10 M03-R11 confirmRequest', () => {
  it('needs a subject, a topic choice, a title and 3-6 valid pillars', () => {
    expect(confirmRequest(draft())).not.toBeNull();
    expect(confirmRequest(draft({ subjectId: null }))).toBeNull();
    expect(confirmRequest(draft({ choice: null }))).toBeNull();
    expect(confirmRequest(draft({ newTitle: '  ' }))).toBeNull();
    expect(confirmRequest(draft({ pillars: draft().pillars.slice(0, 2) }))).toBeNull();
    expect(
      confirmRequest(
        draft({ pillars: [...draft().pillars, { key: 'x', title: 'a'.repeat(201) }] }),
      ),
    ).toBeNull();
  });

  it('keeps the template links only while the detected subject stays chosen', () => {
    const pillars = detectedPillars(
      mockDetection({
        objectives: [
          { title: 'Uno', templateObjectiveId: TEMPLATE },
          { title: 'Dos', templateObjectiveId: null },
          { title: 'Tres', templateObjectiveId: null },
        ],
      }),
    );
    expect(confirmRequest(draft({ pillars, templateTopicId: TEMPLATE }))).toEqual({
      subjectId: SUBJECT,
      newTopic: { title: 'Fracciones', templateTopicId: TEMPLATE },
      objectives: [
        { title: 'Uno', templateObjectiveId: TEMPLATE },
        { title: 'Dos' },
        { title: 'Tres' },
      ],
    });
  });

  it('M03-AC05 sends only renames and additions for an existing topic', () => {
    const topic = mockTopicDetail();
    const pillars = topicPillars(topic);
    const renamed = pillars.map((p, n) => (n === 1 ? { ...p, title: ' Comparar dos ' } : p));
    expect(
      confirmRequest(
        draft({
          choice: { kind: 'existing', topicId: topic.id },
          pillars: [...renamed, { key: 'added', title: 'Sumar fracciones' }],
        }),
      ),
    ).toEqual({
      subjectId: SUBJECT,
      topicId: topic.id,
      objectives: [
        { id: topic.objectives[1]?.id, title: 'Comparar dos' },
        { title: 'Sumar fracciones' },
      ],
    });
  });

  it('offers only detected pillars the topic does not have', () => {
    const pillars = topicPillars(mockTopicDetail());
    const detection = mockDetection({
      objectives: [
        { title: 'comparar fracciones ', templateObjectiveId: null },
        { title: 'Sumar fracciones', templateObjectiveId: null },
      ],
    });
    expect(suggestedPillars(detection, pillars).map((p) => p.title)).toEqual(['Sumar fracciones']);
  });
});

describe('M03-R12 blurryPages', () => {
  it('marks pages under 0.5, from the detection or the pages', () => {
    const material = mockMaterial('needs_confirmation', {
      detection: mockDetection({
        pages: [
          { pageNumber: 1, legibility: 0.49 },
          { pageNumber: 2, legibility: 0.9 },
        ],
      }),
    });
    expect(blurryPages(material)).toEqual([]);
    material.pages = material.pages.map((page) => ({ ...page, legibility: null }));
    expect(blurryPages(material)).toEqual([1]);
  });
});

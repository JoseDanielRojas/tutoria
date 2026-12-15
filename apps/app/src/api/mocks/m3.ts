import type {
  ConfirmMaterialResponse,
  Material,
  MaterialDetection,
  MaterialStatus,
  MaterialSummary,
  StudentSubject,
  Topic,
  TopicDetail,
  UploadTicket,
} from '@tutoria/contracts';

import { MOCK_IDS } from './m1';

/**
 * M3 response fixtures for tests and the mock API (M03-R08). `m3.test.ts` parses each of them
 * with its contract schema (#14), so a contract change that breaks them fails there first.
 * Titles are invented school content; no personal data.
 */
export const MOCK_M3_IDS = {
  math: '6b2f0a4e-9c7d-4e8f-8a3b-1c2d3e4f5a07',
  science: '7c3a1b5f-0d8e-4f9a-9b4c-2d3e4f5a6b08',
  material: '8d4b2c6a-1e9f-4a0b-8c5d-3e4f5a6b7c09',
  secondMaterial: '9e5c3d7b-2f0a-4b1c-9d6e-4f5a6b7c8d10',
  upload: 'af6d4e8c-3a1b-4c2d-8e7f-5a6b7c8d9e11',
  secondUpload: 'b07e5f9d-4b2c-4d3e-9f8a-6b7c8d9e0f12',
  topic: 'c18f6a0e-5c3d-4e4f-8a9b-7c8d9e0f1a13',
  objective: 'd29a7b1f-6d4e-4f5a-9b0c-8d9e0f1a2b14',
} as const;

const AT = '2026-12-10T15:00:00.000Z';
const LATER = '2026-12-10T15:05:00.000Z';

export function mockSubject(overrides: Partial<StudentSubject> = {}): StudentSubject {
  return {
    id: MOCK_M3_IDS.math,
    code: 'math',
    nameEs: 'Matemáticas',
    nameEn: 'Mathematics',
    isLanguage: false,
    enrolled: true,
    topicCount: 3,
    ...overrides,
  };
}

export const mockSubjects: StudentSubject[] = [
  mockSubject(),
  mockSubject({
    id: MOCK_M3_IDS.science,
    code: 'science',
    nameEs: 'Ciencias',
    nameEn: 'Science',
    topicCount: 0,
  }),
];

export function mockUploadTicket(overrides: Partial<UploadTicket> = {}): UploadTicket {
  return {
    uploadId: MOCK_M3_IDS.upload,
    method: 'PUT',
    uploadUrl: `https://storage.tutoria.test/upload/materials/${MOCK_M3_IDS.upload}?token=signed`,
    headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
    expiresAt: LATER,
    maxBytes: 10 * 1024 * 1024,
    ...overrides,
  };
}

export function mockDetection(overrides: Partial<MaterialDetection> = {}): MaterialDetection {
  return {
    subjectId: MOCK_M3_IDS.math,
    subjectCode: 'math',
    topicTitle: 'Fracciones',
    objectives: [
      { title: 'Qué es una fracción', templateObjectiveId: null },
      { title: 'Comparar fracciones', templateObjectiveId: null },
      { title: 'Fracciones equivalentes', templateObjectiveId: null },
    ],
    legibility: 0.92,
    language: 'es',
    warnings: [],
    templateTopicId: null,
    proposal: { action: 'new_topic' },
    pages: [
      { pageNumber: 1, legibility: 0.95 },
      { pageNumber: 2, legibility: 0.92 },
    ],
    ...overrides,
  };
}

export function mockMaterialSummary(overrides: Partial<MaterialSummary> = {}): MaterialSummary {
  return {
    id: MOCK_M3_IDS.material,
    studentId: MOCK_IDS.student,
    kind: 'photo',
    status: 'needs_confirmation',
    subjectId: MOCK_M3_IDS.math,
    topicId: null,
    title: null,
    error: null,
    embedded: false,
    pageCount: 2,
    createdAt: AT,
    confirmedAt: null,
    ...overrides,
  };
}

const pageUrl = (pageNumber: number) =>
  `https://storage.tutoria.test/object/sign/materials/${MOCK_M3_IDS.material}/${pageNumber}.jpg?token=signed`;

/** A full material in `status`; `detection` only once extraction has finished. */
export function mockMaterial(
  status: MaterialStatus = 'needs_confirmation',
  overrides: Partial<Material> = {},
): Material {
  const extracted = status === 'needs_confirmation' || status === 'ready';
  return {
    ...mockMaterialSummary({ status }),
    detection: extracted ? mockDetection() : null,
    pages: [1, 2].map((pageNumber) => ({
      pageNumber,
      legibility: extracted ? 0.9 : null,
      url: pageUrl(pageNumber),
      urlExpiresAt: LATER,
    })),
    ...overrides,
  };
}

export function mockTopic(overrides: Partial<Topic> = {}): Topic {
  return {
    id: MOCK_M3_IDS.topic,
    studentId: MOCK_IDS.student,
    subjectId: MOCK_M3_IDS.math,
    title: 'Fracciones',
    summary: null,
    grade: 4,
    source: 'material',
    templateTopicId: null,
    termLabel: null,
    position: 0,
    objectiveCount: 3,
    createdAt: AT,
    updatedAt: LATER,
    ...overrides,
  };
}

export function mockTopicDetail(overrides: Partial<TopicDetail> = {}): TopicDetail {
  const titles = ['Qué es una fracción', 'Comparar fracciones', 'Fracciones equivalentes'];
  return {
    ...mockTopic(),
    objectives: titles.map((title, position) => ({
      id:
        position === 0
          ? MOCK_M3_IDS.objective
          : `d29a7b1f-6d4e-4f5a-9b0c-8d9e0f1a2b1${position + 4}`,
      topicId: MOCK_M3_IDS.topic,
      title,
      description: null,
      position,
      templateObjectiveId: null,
    })),
    ...overrides,
  };
}

export function mockConfirmResponse(): ConfirmMaterialResponse {
  return {
    material: mockMaterial('ready', {
      topicId: MOCK_M3_IDS.topic,
      title: 'Fracciones',
      confirmedAt: LATER,
    }),
    topic: mockTopicDetail(),
  };
}

import { describe, expect, it } from 'vitest';
import {
  ConfirmMaterialRequest,
  CreateMaterialRequest,
  CreateUploadRequest,
  MaterialDetection,
  UPLOAD_MAX_BYTES,
} from './index.ts';

const ID = '00000000-0000-0000-0000-000000000001';
const ID2 = '00000000-0000-0000-0000-000000000002';
const MB = 1024 * 1024;

describe('BE-ING-01 uploads contract', () => {
  it('BE-ING-01 accepts images up to 10 MB and PDFs up to 20 MB', () => {
    expect(UPLOAD_MAX_BYTES['image/jpeg']).toBe(10 * MB);
    expect(UPLOAD_MAX_BYTES['application/pdf']).toBe(20 * MB);
    const ok = CreateUploadRequest.safeParse({
      purpose: 'material',
      contentType: 'application/pdf',
      sizeBytes: 20 * MB,
    });
    expect(ok.success).toBe(true);
    const big = CreateUploadRequest.safeParse({
      purpose: 'material',
      contentType: 'image/jpeg',
      sizeBytes: 10 * MB + 1,
    });
    expect(big.success).toBe(false);
    expect(big.error?.issues[0]?.path).toEqual(['sizeBytes']);
  });

  it('BE-ING-01 rejects unknown content types and file names', () => {
    expect(
      CreateUploadRequest.safeParse({ purpose: 'material', contentType: 'image/gif', sizeBytes: 1 })
        .success,
    ).toBe(false);
    expect(
      CreateUploadRequest.safeParse({
        purpose: 'material',
        contentType: 'image/png',
        sizeBytes: 1,
        fileName: 'sofia.png',
      }).success,
    ).toBe(false);
    expect(
      CreateUploadRequest.safeParse({
        purpose: 'calendar_import',
        contentType: 'image/png',
        sizeBytes: 1,
      }).success,
    ).toBe(false);
  });
});

describe('BE-ING-05 materials contract', () => {
  it('rejects duplicate upload ids and more than 10 pages', () => {
    expect(CreateMaterialRequest.safeParse({ studentId: ID, uploadIds: [ID, ID] }).success).toBe(
      false,
    );
    const many = Array.from(
      { length: 11 },
      (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    );
    expect(CreateMaterialRequest.safeParse({ studentId: ID, uploadIds: many }).success).toBe(false);
  });

  const objectives = [{ title: 'Uno' }, { title: 'Dos' }, { title: 'Tres' }];

  it('BE-ING-05 confirm needs exactly one of topicId and newTopic', () => {
    expect(ConfirmMaterialRequest.safeParse({ subjectId: ID, objectives }).success).toBe(false);
    expect(
      ConfirmMaterialRequest.safeParse({
        subjectId: ID,
        topicId: ID2,
        newTopic: { title: 'Fracciones' },
        objectives,
      }).success,
    ).toBe(false);
    expect(
      ConfirmMaterialRequest.safeParse({ subjectId: ID, topicId: ID2, objectives: [] }).success,
    ).toBe(true);
  });

  it('BE-ING-05 a new topic needs 3-6 new objectives', () => {
    const base = { subjectId: ID, newTopic: { title: 'Fracciones' } };
    expect(ConfirmMaterialRequest.safeParse({ ...base, objectives }).success).toBe(true);
    expect(
      ConfirmMaterialRequest.safeParse({ ...base, objectives: objectives.slice(0, 2) }).success,
    ).toBe(false);
    expect(
      ConfirmMaterialRequest.safeParse({
        ...base,
        objectives: [...objectives, ...objectives, { title: 'Siete' }],
      }).success,
    ).toBe(false);
    expect(
      ConfirmMaterialRequest.safeParse({
        ...base,
        objectives: [{ id: ID, title: 'x' }, ...objectives],
      }).success,
    ).toBe(false);
  });

  it('BE-ING-04 detection carries an existing-topic or new-topic proposal', () => {
    const detection = {
      subjectId: ID,
      subjectCode: 'math',
      topicTitle: 'Fracciones',
      objectives: [{ title: 'Uno', templateObjectiveId: null }],
      legibility: 0.9,
      language: 'es',
      warnings: [],
      templateTopicId: null,
      pages: [{ pageNumber: 1, legibility: 0.9 }],
    };
    expect(
      MaterialDetection.safeParse({
        ...detection,
        proposal: { action: 'existing_topic', topicId: ID2, similarity: 0.9 },
      }).success,
    ).toBe(true);
    expect(
      MaterialDetection.safeParse({ ...detection, proposal: { action: 'new_topic' } }).success,
    ).toBe(true);
  });

  it('BE-ING-01 BE-TUT-03 photo answers accept images up to 10 MB only', () => {
    const photo = { purpose: 'answer_photo', contentType: 'image/webp', sizeBytes: 1000 };
    expect(CreateUploadRequest.safeParse(photo).success).toBe(true);
    expect(
      CreateUploadRequest.safeParse({ ...photo, contentType: 'application/pdf' }).success,
    ).toBe(false);
    expect(
      CreateUploadRequest.safeParse({ ...photo, sizeBytes: 10 * 1024 * 1024 + 1 }).success,
    ).toBe(false);
  });
});

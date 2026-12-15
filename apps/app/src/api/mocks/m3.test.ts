import {
  ConfirmMaterialResponse,
  ErrorResponse,
  Material,
  MaterialList,
  StudentSubjectList,
  TopicDetail,
  TopicList,
  UploadTicket,
} from '@tutoria/contracts';

import { createLogger, type LogSink } from '@/lib/logger';

import type { ApiClient, ApiRequest, ApiResult } from '../client';
import { classifyError } from '../errors';
import { createM3Api } from '../m3';

import { MOCK_IDS, mockError } from './m1';
import {
  MOCK_M3_IDS,
  mockConfirmResponse,
  mockMaterial,
  mockMaterialSummary,
  mockSubjects,
  mockTopic,
  mockTopicDetail,
  mockUploadTicket,
} from './m3';

describe('M03-R08 M3 mocks match the contract (#14)', () => {
  it.each([
    ['StudentSubjectList', StudentSubjectList, { subjects: mockSubjects }],
    ['UploadTicket', UploadTicket, mockUploadTicket()],
    ['Material uploaded', Material, mockMaterial('uploaded')],
    ['Material processing', Material, mockMaterial('processing')],
    ['Material needs_confirmation', Material, mockMaterial('needs_confirmation')],
    ['Material failed', Material, mockMaterial('failed', { error: 'AI_UNAVAILABLE', pages: [] })],
    [
      'MaterialList',
      MaterialList,
      {
        materials: [
          mockMaterialSummary(),
          mockMaterialSummary({ id: MOCK_M3_IDS.secondMaterial, status: 'processing' }),
        ],
      },
    ],
    ['TopicList', TopicList, { topics: [mockTopic()] }],
    ['TopicDetail', TopicDetail, mockTopicDetail()],
    ['ConfirmMaterialResponse', ConfirmMaterialResponse, mockConfirmResponse()],
    ['ErrorResponse', ErrorResponse, mockError('AI_BUDGET_EXCEEDED')],
  ])('%s', (_name, schema, value) => {
    const parsed = schema.safeParse(value);
    expect(parsed.error?.issues ?? []).toEqual([]);
  });
});

/** A client that answers each request with `respond` and records what it was asked. */
function fakeClient(respond: (request: ApiRequest) => ApiResult) {
  const requests: ApiRequest[] = [];
  const client: ApiClient = {
    request: async (request) => {
      requests.push(request);
      return respond(request);
    },
  };
  return { client, requests };
}

const ok = (data: unknown, status = 200): ApiResult => ({ ok: true, status, data });
const shape = ({ method, path, auth, query, headers }: ApiRequest) => ({
  method,
  path,
  auth,
  query,
  headers,
});

describe('M03-R07 M03-R08 M3 endpoints', () => {
  it('sends each call with its method, path, auth, query and headers', async () => {
    const { client, requests } = fakeClient(() => ok(null));
    const api = createM3Api(client);
    await api.listSubjects('guardian', MOCK_IDS.student);
    await api.createUpload('student', {
      purpose: 'material',
      contentType: 'image/jpeg',
      sizeBytes: 1200,
    });
    await api.createMaterial(
      'guardian',
      { studentId: MOCK_IDS.student, uploadIds: [MOCK_M3_IDS.upload] },
      'material-key-0001',
    );
    await api.getMaterial('student', MOCK_M3_IDS.material);
    await api.listMaterials('guardian', MOCK_IDS.student, { limit: 20 });
    await api.listTopics(MOCK_IDS.student, MOCK_M3_IDS.math);
    await api.getTopic(MOCK_M3_IDS.topic);
    expect(requests.map(shape)).toEqual([
      {
        method: 'GET',
        path: `/v1/students/${MOCK_IDS.student}/subjects`,
        auth: 'guardian',
        query: undefined,
        headers: undefined,
      },
      {
        method: 'POST',
        path: '/v1/uploads',
        auth: 'student',
        query: undefined,
        headers: undefined,
      },
      {
        method: 'POST',
        path: '/v1/materials',
        auth: 'guardian',
        query: undefined,
        headers: { 'Idempotency-Key': 'material-key-0001' },
      },
      {
        method: 'GET',
        path: `/v1/materials/${MOCK_M3_IDS.material}`,
        auth: 'student',
        query: undefined,
        headers: undefined,
      },
      {
        method: 'GET',
        path: `/v1/students/${MOCK_IDS.student}/materials`,
        auth: 'guardian',
        query: { limit: '20' },
        headers: undefined,
      },
      {
        method: 'GET',
        path: `/v1/students/${MOCK_IDS.student}/topics`,
        auth: 'guardian',
        query: { subjectId: MOCK_M3_IDS.math },
        headers: undefined,
      },
      {
        method: 'GET',
        path: `/v1/topics/${MOCK_M3_IDS.topic}`,
        auth: 'guardian',
        query: undefined,
        headers: undefined,
      },
    ]);
  });

  it('confirms as the guardian only, with its idempotency key', async () => {
    const { client, requests } = fakeClient(() => ok(mockConfirmResponse()));
    const result = await createM3Api(client).confirmMaterial(
      MOCK_M3_IDS.material,
      { subjectId: MOCK_M3_IDS.math, topicId: MOCK_M3_IDS.topic, objectives: [] },
      'confirm-key-0001',
    );
    expect(result).toEqual({ ok: true, data: mockConfirmResponse() });
    expect(shape(requests[0]!)).toEqual({
      method: 'POST',
      path: `/v1/materials/${MOCK_M3_IDS.material}/confirm`,
      auth: 'guardian',
      query: undefined,
      headers: { 'Idempotency-Key': 'confirm-key-0001' },
    });
  });

  it('refuses an idempotency key the API would reject', () => {
    const { client } = fakeClient(() => ok(null));
    expect(() =>
      createM3Api(client).createMaterial(
        'guardian',
        { studentId: MOCK_IDS.student, uploadIds: [MOCK_M3_IDS.upload] },
        'short',
      ),
    ).toThrow('Invalid idempotency key');
  });

  it('parses responses and logs a body outside the contract without its content', async () => {
    const logged: Parameters<LogSink>[0][] = [];
    const material = mockMaterial('needs_confirmation');
    const { client } = fakeClient((request) =>
      request.path.startsWith('/v1/materials/')
        ? ok(material)
        : ok({ materials: [{ ...mockMaterialSummary(), status: 'lost' }] }),
    );
    const api = createM3Api(
      client,
      createLogger((event) => logged.push(event)),
    );
    await expect(api.getMaterial('guardian', MOCK_M3_IDS.material)).resolves.toEqual({
      ok: true,
      data: material,
    });
    await expect(api.listMaterials('guardian', MOCK_IDS.student)).resolves.toEqual({
      ok: false,
      error: { kind: 'unknown', status: 200, code: null },
    });
    expect(logged).toEqual([
      {
        name: 'api.invalid_response',
        data: {
          method: 'GET',
          route: `/v1/students/${MOCK_IDS.student}/materials`,
          status: 200,
        },
      },
    ]);
    expect(JSON.stringify(logged)).not.toContain('storage.tutoria.test');
  });

  it('M03-R18 passes the AI budget error through to the screens', async () => {
    const error = classifyError(402, mockError('AI_BUDGET_EXCEEDED'));
    const { client } = fakeClient(() => ({ ok: false, error }));
    await expect(
      createM3Api(client).createMaterial('guardian', {
        studentId: MOCK_IDS.student,
        uploadIds: [MOCK_M3_IDS.upload],
      }),
    ).resolves.toEqual({ ok: false, error: { kind: 'aiBudgetExceeded' } });
  });

  it('encodes ids in paths', async () => {
    const { client, requests } = fakeClient(() => ok(mockMaterial()));
    await createM3Api(client).getMaterial('guardian', 'a/b?c');
    expect(requests[0]?.path).toBe('/v1/materials/a%2Fb%3Fc');
  });
});

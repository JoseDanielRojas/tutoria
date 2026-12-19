import {
  ConsentList,
  ConsentState,
  DEVICE_ID_HEADER,
  DeviceList,
  GuardianMe,
  GuardianPinVerifyResponse,
  LegalVersions,
  OnboardingResponse,
  PairDeviceResponse,
  SchoolSearchResponse,
  Student,
  StudentList,
  StudentSessionResponse,
  SubjectCatalogResponse,
  type ConsentRequest,
  type CreateStudentRequest,
  type GuardianPinRequest,
  type OnboardingRequest,
  type PairDeviceRequest,
  type StudentSessionRequest,
  type UpdateStudentRequest,
} from '@tutoria/contracts';

import { logger, type Logger } from '@/lib/logger';

import type { ApiClient, ApiRequest } from './client';
import type { ApiError, Schema } from './errors';

/** A parsed response, or the app error the screens switch on. */
export type M1Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** Thrown by `dataOf` for reads whose screens show a load error; carries the kind only. */
export class ApiFailure extends Error {
  constructor(readonly error: ApiError) {
    super(`API ${error.kind}`);
    this.name = 'ApiFailure';
  }
}

/** The data of a read, or an `ApiFailure` for the screens whose loads reject. */
export async function dataOf<T>(result: Promise<M1Result<T>>): Promise<T> {
  const settled = await result;
  if (settled.ok) return settled.data;
  throw new ApiFailure(settled.error);
}

/** `offline` stays `offline`; any other error is `unknown` for screens with no finer state. */
export const offlineOrUnknown = (error: ApiError): 'offline' | 'unknown' =>
  error.kind === 'offline' ? 'offline' : 'unknown';

/**
 * Whether a `VALIDATION` error names `code` in its `details`. The API sends
 * `[{ path, code }]` there (BE-X-04); the contract leaves `details` open, so this reads it
 * defensively.
 */
export function hasValidationCode(error: ApiError, code: string): boolean {
  if (error.kind !== 'validation' || !Array.isArray(error.details)) return false;
  return error.details.some(
    (issue: unknown) =>
      typeof issue === 'object' && issue !== null && 'code' in issue && issue.code === code,
  );
}

/** `204 No Content`: the client gives `null` for an empty body. */
const NO_CONTENT: Schema<null> = {
  safeParse: (value) => (value === null ? { success: true, data: null } : { success: false }),
};

const id = (value: string) => encodeURIComponent(value);

/**
 * Sends `request` and parses a 2xx body with `schema`. A body that does not match is `unknown`
 * and logs `api.invalid_response` with the method, route and status only. Shared by the
 * per-module APIs (`m1.ts`, `m3.ts`).
 */
export function createCaller(client: ApiClient, log: Logger = logger) {
  return async function call<T>(request: ApiRequest, schema: Schema<T>): Promise<M1Result<T>> {
    const result = await client.request(request);
    if (!result.ok) return result;
    const parsed = schema.safeParse(result.data);
    if (parsed.success) return { ok: true, data: parsed.data };
    log.event('api.invalid_response', {
      method: request.method,
      route: request.path,
      status: result.status,
    });
    return { ok: false, error: { kind: 'unknown', status: result.status, code: null } };
  };
}

/**
 * The M1 endpoints (M01-R20), each response parsed with its `packages/contracts` schema. A 2xx
 * body that does not match is `unknown` and logs `api.invalid_response` with the route and status
 * only. Request bodies are typed with the contract; the screens validate what the user typed.
 */
export function createM1Api(client: ApiClient, log: Logger = logger) {
  const call = createCaller(client, log);

  return {
    // Identity and onboarding (BE-AUTH-01, BE-AUTH-07) ----------------------------------------
    /** `GET /v1/me` with the guardian session. */
    guardianMe: () => call({ method: 'GET', path: '/v1/me', auth: 'guardian' }, GuardianMe),
    /** `GET /v1/legal/versions`: public, read before the family exists. */
    legalVersions: () =>
      call({ method: 'GET', path: '/v1/legal/versions', auth: 'none' }, LegalVersions),
    onboard: (body: OnboardingRequest) =>
      call({ method: 'POST', path: '/v1/onboarding', auth: 'guardian', body }, OnboardingResponse),

    // Consents (BE-AUTH-08) --------------------------------------------------------------------
    listConsents: () =>
      call({ method: 'GET', path: '/v1/consents', auth: 'guardian' }, ConsentList),
    recordConsent: (body: ConsentRequest) =>
      call({ method: 'POST', path: '/v1/consents', auth: 'guardian', body }, ConsentState),

    // Students and schools (BE-AUTH-02, BE-AUTH-03, BE-AUTH-13) ---------------------------------
    listStudents: () =>
      call({ method: 'GET', path: '/v1/students', auth: 'guardian' }, StudentList),
    getStudent: (studentId: string) =>
      call({ method: 'GET', path: `/v1/students/${id(studentId)}`, auth: 'guardian' }, Student),
    createStudent: (body: CreateStudentRequest) =>
      call({ method: 'POST', path: '/v1/students', auth: 'guardian', body }, Student),
    updateStudent: (studentId: string, body: UpdateStudentRequest) =>
      call(
        { method: 'PATCH', path: `/v1/students/${id(studentId)}`, auth: 'guardian', body },
        Student,
      ),
    setStudentPin: (studentId: string, pin: string) =>
      call(
        {
          method: 'PUT',
          path: `/v1/students/${id(studentId)}/pin`,
          auth: 'guardian',
          body: { pin },
        },
        NO_CONTENT,
      ),
    /** The search text goes in the query string, which the client never logs. */
    searchSchools: (q: string) =>
      call(
        { method: 'GET', path: '/v1/schools', auth: 'guardian', query: { q } },
        SchoolSearchResponse,
      ),

    /** `GET /v1/subjects` (BE-AUTH-14): the global subject catalog for the subject chips. */
    listSubjects: () =>
      call({ method: 'GET', path: '/v1/subjects', auth: 'guardian' }, SubjectCatalogResponse),

    // Guardian PIN (BE-AUTH-09, BE-AUTH-10) ----------------------------------------------------
    setGuardianPin: (body: GuardianPinRequest) =>
      call({ method: 'PUT', path: '/v1/me/pin', auth: 'guardian', body }, NO_CONTENT),
    verifyGuardianPin: (deviceId: string, pin: string) =>
      call(
        {
          method: 'POST',
          path: '/v1/me/pin/verify',
          auth: 'guardian',
          body: { pin },
          headers: { [DEVICE_ID_HEADER]: deviceId },
        },
        GuardianPinVerifyResponse,
      ),

    // Devices and student sessions (BE-AUTH-04, BE-AUTH-05, BE-AUTH-06) ------------------------
    pairDevice: (body: PairDeviceRequest) =>
      call({ method: 'POST', path: '/v1/devices', auth: 'guardian', body }, PairDeviceResponse),
    listDevices: () => call({ method: 'GET', path: '/v1/devices', auth: 'guardian' }, DeviceList),
    revokeDevice: (deviceId: string) =>
      call({ method: 'DELETE', path: `/v1/devices/${id(deviceId)}`, auth: 'guardian' }, NO_CONTENT),
    /** No Authorization header: the device secret in the body authenticates. */
    startStudentSession: (body: StudentSessionRequest) =>
      call(
        { method: 'POST', path: '/v1/student-sessions', auth: 'none', body },
        StudentSessionResponse,
      ),
  };
}

export type M1Api = ReturnType<typeof createM1Api>;

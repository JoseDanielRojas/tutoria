import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AdminSafetyAlert,
  AdminSafetyAlertDetail,
  AdminSafetyAlertList,
  AdminUsageQuery,
  CloseFamilyRequest,
  DataRequest,
  SafetyAlertQuery,
  UpdateBudgetRequest,
  UpdateSafetyAlertRequest,
} from '../index.ts';

const keys = (schema: z.ZodType): string[] =>
  Object.keys(z.toJSONSchema(schema, { unrepresentable: 'any' })['properties'] ?? {});

describe('BE-ADM-04 BE-PRV-04 contract shapes', () => {
  it('BE-ADM-04 FE-ADM-04 the admin queue never carries the excerpt; the detail does', () => {
    expect(keys(AdminSafetyAlert)).not.toContain('excerpt');
    expect(JSON.stringify(z.toJSONSchema(AdminSafetyAlertList))).not.toContain('excerpt');
    expect(keys(AdminSafetyAlertDetail)).toContain('excerpt');
  });

  it('BE-PRV-04 data requests expose a download link, never the storage path or error text', () => {
    expect(keys(DataRequest)).toEqual(
      expect.not.arrayContaining(['resultPath', 'result_path', 'error']),
    );
  });

  it('BE-SAF-06 only "reviewed" is accepted when updating an alert', () => {
    expect(UpdateSafetyAlertRequest.safeParse({ status: 'reviewed' }).success).toBe(true);
    expect(UpdateSafetyAlertRequest.safeParse({ status: 'open' }).success).toBe(false);
    expect(SafetyAlertQuery.safeParse({ status: 'nope' }).success).toBe(false);
  });

  it('BE-ADM-06 budgets are cents within 0..10000', () => {
    expect(UpdateBudgetRequest.safeParse({ monthlyBudgetUsd: 12.34 }).success).toBe(true);
    expect(UpdateBudgetRequest.safeParse({ monthlyBudgetUsd: 0.9 }).success).toBe(true);
    expect(UpdateBudgetRequest.safeParse({ monthlyBudgetUsd: 1.234 }).success).toBe(false);
    expect(UpdateBudgetRequest.safeParse({ monthlyBudgetUsd: -1 }).success).toBe(false);
  });

  it('BE-ADM-03 usage ranges are ordered and at most a year', () => {
    expect(AdminUsageQuery.safeParse({ from: '2026-12-01', to: '2026-12-31' }).success).toBe(true);
    expect(AdminUsageQuery.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(false);
    expect(AdminUsageQuery.safeParse({ from: '2025-01-01', to: '2026-12-31' }).success).toBe(false);
  });

  it('BE-PRV-03 closing a family needs the typed confirmation', () => {
    expect(CloseFamilyRequest.safeParse({}).success).toBe(false);
    expect(CloseFamilyRequest.safeParse({ confirmFamilyName: 'Familia' }).success).toBe(true);
  });
});

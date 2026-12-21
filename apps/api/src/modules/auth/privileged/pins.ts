// PIN hashes are server-only (DB-16): role `authenticated` cannot select, insert or update
// `profiles.pin_hash` / `students.pin_hash`. They are read and written only here, with the
// service role, always filtered by the caller's family_id (DB-04). Hashes never leave the API.
import type { Db, DB } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { sql, type Transaction } from 'kysely';

/**
 * The guardian's own PIN hash (BE-AUTH-09/10). `undefined` when the profile does not exist in
 * that family; `null` when no PIN is set yet.
 */
export async function findGuardianPinHash(
  db: Db,
  familyId: string,
  profileId: string,
): Promise<string | null | undefined> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.guardian_pin' },
    (tx, scope) =>
      tx
        .selectFrom('profiles')
        .select('pin_hash')
        .where('id', '=', profileId)
        .where('family_id', '=', scope.familyId ?? '')
        .executeTakeFirst(),
  );
  return row ? row.pin_hash : undefined;
}

/** Stores the guardian's argon2id PIN hash (BE-AUTH-09). Returns false if no such profile. */
export async function storeGuardianPinHash(
  db: Db,
  familyId: string,
  profileId: string,
  pinHash: string,
): Promise<boolean> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.set_guardian_pin' },
    (tx, scope) =>
      tx
        .updateTable('profiles')
        .set({ pin_hash: pinHash })
        .where('id', '=', profileId)
        .where('family_id', '=', scope.familyId ?? '')
        .returning('id')
        .executeTakeFirst(),
  );
  return row !== undefined;
}

/** Stores a student's argon2id PIN hash (BE-AUTH-03). Returns false if not in that family. */
export async function storeStudentPinHash(
  db: Db,
  familyId: string,
  studentId: string,
  pinHash: string,
): Promise<boolean> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.set_student_pin' },
    (tx, scope) =>
      tx
        .updateTable('students')
        .set({ pin_hash: pinHash })
        .where('id', '=', studentId)
        .where('family_id', '=', scope.familyId ?? '')
        .returning('id')
        .executeTakeFirst(),
  );
  return row !== undefined;
}

/**
 * Stores a new student's PIN hash inside the caller's user-context transaction, so the student
 * and its PIN commit or roll back together (BE-AUTH-02). Switches that transaction to the
 * service role for this one statement (filtered by family_id, DB-04) and back to
 * `authenticated`. If the update fails the transaction aborts and the role reverts with it.
 */
export async function storeStudentPinHashInTx(
  tx: Transaction<DB>,
  familyId: string,
  studentId: string,
  pinHash: string,
): Promise<boolean> {
  await sql`set local role service_role`.execute(tx);
  const row = await tx
    .updateTable('students')
    .set({ pin_hash: pinHash })
    .where('id', '=', studentId)
    .where('family_id', '=', familyId)
    .returning('id')
    .executeTakeFirst();
  await sql`set local role authenticated`.execute(tx);
  return row !== undefined;
}

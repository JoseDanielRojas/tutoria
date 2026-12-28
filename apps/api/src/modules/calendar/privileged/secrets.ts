// Connection secrets (private iCal URLs) in `integration_secrets` [DB-34]: service-only table,
// AES-256-GCM with TOKEN_ENCRYPTION_KEY + key_version. Always filtered by family_id (DB-04).
// The plaintext is never logged or returned by the API.
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { secretAad, type SecretBox } from '../../../lib/secret-box.ts';

const OWNER_TABLE = 'calendar_connections';

export async function storeConnectionSecret(
  db: Db,
  box: SecretBox,
  input: { familyId: string; connectionId: string; plaintext: string },
): Promise<void> {
  const { ciphertext, keyVersion } = box.encrypt(
    input.plaintext,
    secretAad(OWNER_TABLE, input.connectionId, input.familyId),
  );
  await withServiceRole(
    db,
    { actor: 'integrations', familyId: input.familyId, reason: 'calendar.secret.store' },
    (tx) =>
      tx
        .insertInto('integration_secrets')
        .values({
          family_id: input.familyId,
          owner_table: OWNER_TABLE,
          owner_id: input.connectionId,
          ciphertext,
          key_version: keyVersion,
        })
        .onConflict((oc) =>
          oc
            .columns(['owner_table', 'owner_id'])
            .doUpdateSet({ ciphertext, key_version: keyVersion })
            .where('integration_secrets.family_id', '=', input.familyId),
        )
        .execute(),
  );
}

/** Decrypted secret, or null when missing. Throws if it cannot be decrypted (key/aad mismatch). */
export async function readConnectionSecret(
  db: Db,
  box: SecretBox,
  input: { familyId: string; connectionId: string },
): Promise<string | null> {
  const row = await withServiceRole(
    db,
    { actor: 'integrations', familyId: input.familyId, reason: 'calendar.secret.read' },
    (tx) =>
      tx
        .selectFrom('integration_secrets')
        .select(['ciphertext', 'key_version'])
        .where('family_id', '=', input.familyId)
        .where('owner_table', '=', OWNER_TABLE)
        .where('owner_id', '=', input.connectionId)
        .executeTakeFirst(),
  );
  if (!row) return null;
  return box.decrypt(
    { ciphertext: row.ciphertext, keyVersion: row.key_version },
    secretAad(OWNER_TABLE, input.connectionId, input.familyId),
  );
}

export async function deleteConnectionSecret(
  db: Db,
  input: { familyId: string; connectionId: string },
): Promise<void> {
  await withServiceRole(
    db,
    { actor: 'integrations', familyId: input.familyId, reason: 'calendar.secret.delete' },
    (tx) =>
      tx
        .deleteFrom('integration_secrets')
        .where('family_id', '=', input.familyId)
        .where('owner_table', '=', OWNER_TABLE)
        .where('owner_id', '=', input.connectionId)
        .execute(),
  );
}

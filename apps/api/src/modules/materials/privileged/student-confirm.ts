// A student confirming their own material (BE-ING-05, §4 "G,S"): topics and learning
// objectives are guardian-writable only under RLS (specs/database.md §4), so the write runs with
// the service role. confirmMaterialTx filters every query by family_id and by the student.
import type { ConfirmMaterialRequest } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { confirmMaterialTx } from '../confirm.ts';

export function confirmAsStudent(
  db: Db,
  input: { familyId: string; studentId: string; materialId: string; now: Date },
  body: ConfirmMaterialRequest,
): Promise<{ studentId: string; topicId: string }> {
  return withServiceRole(
    db,
    { actor: 'ingest', familyId: input.familyId, reason: 'materials.confirm' },
    (tx, scope) =>
      confirmMaterialTx(
        tx,
        { familyId: scope.familyId ?? '', studentId: input.studentId, now: input.now },
        input.materialId,
        body,
      ),
  );
}

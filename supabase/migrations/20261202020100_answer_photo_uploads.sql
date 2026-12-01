-- =============================================================================
-- Photo answers through the uploads flow
-- Spec: specs/backend.md §4 Uploads, §6.1 `photo` input {uploadId}; BE-ING-01, BE-TUT-03,
-- BE-GRD-03; specs/database.md DB-05
--
-- A photo of handwritten work is uploaded like a material page (`POST /v1/uploads`,
-- purpose `answer_photo`), then referenced by `uploadId` in a tutor turn or an
-- assessment answer. It always belongs to one student; only calendar imports have
-- no student. Objects live in the private `answers` bucket under the family prefix
-- (`answers/{family_id}/{upload_id}.{ext}`) so family deletion stays a prefix delete.
-- =============================================================================

alter type upload_purpose add value if not exists 'answer_photo';

-- Was: (purpose = 'material') = (student_id is not null). Written without the new
-- enum value (it cannot be used in the transaction that adds it).
alter table uploads drop constraint uploads_check;
alter table uploads add constraint uploads_student_check
  check ((purpose = 'calendar_import') = (student_id is null));

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('answers', 'answers', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

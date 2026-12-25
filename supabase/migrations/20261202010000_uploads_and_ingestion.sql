-- =============================================================================
-- Content ingestion (M3, M4): uploads + material embedding state
-- Spec: specs/backend.md §4 (Uploads, Materials), §5 BE-ING-01..07; specs/database.md DB-02..05
--
-- 1. `uploads`: one row per signed upload URL handed out by `POST /v1/uploads`.
--    The client PUTs the file to Storage at `storage_path` (a temporary key under
--    the family prefix); `POST /v1/materials` checks the object, moves it to the
--    final page path `materials/{family_id}/{material_id}/{page}.{ext}`
--    (BE-ING-01) and marks the upload `attached`. Purpose `calendar_import` is
--    for `.ics`/`.csv` files of `POST /v1/calendar-imports` (guardian only, no
--    student). Never stores file names or content (DB-31).
-- 2. `materials.embedded_at`: set by the `material.embed` job (BE-ING-06) once
--    the chunks are stored, so the job is idempotent and a sweeper can find
--    ready materials that still need embedding.
-- 3. Private Storage buckets (only where the Storage schema exists: Supabase).
-- =============================================================================

create type upload_purpose as enum ('material', 'calendar_import');
create type upload_status  as enum ('pending', 'attached');

create table uploads (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references families(id) on delete cascade,
  student_id      uuid,
  purpose         upload_purpose not null,
  status          upload_status not null default 'pending',
  content_type    text not null,
  size_bytes      bigint not null check (size_bytes > 0),
  storage_path    text not null unique,      -- "<bucket>/<key>", e.g. materials/{family_id}/uploads/{id}.jpg
  created_by_role app_role not null,
  material_id     uuid,
  page_number     int,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  attached_at     timestamptz,
  unique (id, family_id),
  check ((purpose = 'material') = (student_id is not null)),
  check ((status = 'attached') = (attached_at is not null)),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (material_id, family_id) references materials(id, family_id) on delete cascade
);
create index on uploads (family_id, created_at desc);
create index on uploads (student_id);
create index on uploads (material_id);

-- Guardian: whole family. Student: own uploads only (rows without a student are
-- calendar imports, guardian only). [DB-01, DB-02]
call app.apply_family_policies('uploads', 'student_id', true);
-- Sibling isolation on writes: an attached upload must point at the student's own material.
alter policy student_all on uploads
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and (material_id is null or app.student_owns_material(material_id)));
revoke all on uploads from anon;
grant select, insert, update, delete on uploads to authenticated;
grant all on uploads to service_role;

alter table materials add column embedded_at timestamptz;

-- Private buckets [BE-ING-01, CLAUDE.md: photos live in private buckets]. No policies on
-- storage.objects: only the service role (API/worker) and signed URLs reach the objects.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('materials', 'materials', false, 20971520,
       array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      ('imports', 'imports', false, 2097152,
       array['text/calendar', 'text/csv'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

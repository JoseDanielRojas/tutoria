-- Private bucket for student data exports [BE-PRV-01]. `export.student` writes
-- `exports/{family_id}/{request_id}.zip`; the guardian downloads it through a signed URL.
-- No policies on storage.objects: only the service role and signed URLs reach the objects.
-- No size limit here: an export holds every material page and photo answer of the student.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('exports', 'exports', false, null, array['application/zip'])
    on conflict (id) do update
      set public = false,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

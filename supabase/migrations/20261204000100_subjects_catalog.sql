-- Global subject catalog (specs/database.md §6). `subjects` is global (specs/database.md) and
-- must exist in every environment: without it no student can be enrolled and no material can
-- be confirmed (POST /v1/materials/:id/confirm requires subjectId). It lives in a migration,
-- not seed.sql, because the seed only runs locally on `supabase db reset`, never on `db push`.
insert into subjects (code, name_es, name_en, is_language) values
  ('spanish', 'Español', 'Spanish', true),
  ('math', 'Matemáticas', 'Math', false),
  ('social_studies', 'Estudios Sociales', 'Social Studies', false),
  ('science', 'Ciencias', 'Science', false),
  ('english', 'Inglés', 'English', true),
  ('french', 'Francés', 'French', true)
on conflict (code) do nothing;

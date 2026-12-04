-- Local development seed, applied after migrations on `supabase db reset`.
-- Never put real family data here. Contents: specs/database.md (Seed). The demo family and
-- template curriculum listed there are still to come.

-- Global subject catalog (`subjects` is global, specs/database.md). Without it no student can be
-- enrolled and no material can be confirmed (POST /v1/materials/:id/confirm requires subjectId).
insert into subjects (code, name_es, name_en, is_language) values
  ('spanish', 'Español', 'Spanish', true),
  ('math', 'Matemáticas', 'Math', false),
  ('social_studies', 'Estudios Sociales', 'Social Studies', false),
  ('science', 'Ciencias', 'Science', false),
  ('english', 'Inglés', 'English', true),
  ('french', 'Francés', 'French', true)
on conflict (code) do nothing;

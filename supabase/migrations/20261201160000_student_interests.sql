-- =============================================================================
-- Student interests: fixed id list + free-text extra [DB-18, BE-AUTH-02]
-- M01-R05: the add-student form picks 1-3 interests from a fixed list (each id
-- has cover art per subject) and may type one extra interest.
--   * students.interests: every element must be a known interest id
--     (INTEREST_IDS in packages/contracts) and there are at most 3. The empty
--     array (column default) stays valid; the API requires 1-3 on create.
--     Changing the list needs a new migration that replaces this check.
--   * students.interest_other: optional free text, 1-40 chars. Student
--     content: prompt wording only, never logged.
-- =============================================================================

alter table students add constraint students_interests_known
  check (
    cardinality(interests) <= 3
    and interests <@ array[
      'soccer', 'animals', 'space', 'dinosaurs', 'music', 'art',
      'video-games', 'cooking', 'nature', 'robots', 'dance', 'superheroes'
    ]::text[]
  );

alter table students add column interest_other text;
alter table students add constraint students_interest_other_length
  check (interest_other is null or char_length(interest_other) between 1 and 40);

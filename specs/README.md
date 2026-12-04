# Specs

Spec-driven development: every change starts as a spec, gets reviewed, then is implemented task by task with Claude Code.

## Layout

```
specs/
  README.md            this file: workflow + ID conventions
  backend.md           system spec: API, jobs, tutor engine, AI layer      (BE-*)
  frontend.md          system spec: app structure, screens, components     (FE-*)
  database.md          schema, RLS, retention                              (DB-*)
  features/
    _TEMPLATE.md
    M01-accounts/      spec.md  design.md  tasks.md
    M02-calendar/
    X01-frankie-brand/ cross-cutting slices (X<nn>) that are not one scope module
    ...                one folder per module M1..M12 (scope section 3)
```

System specs describe **how the whole thing works** and change rarely. Feature specs describe **one deliverable slice** in detail and are where daily work happens.

## Workflow

1. **Spec PR** (`spec/<slug>`): write `spec.md` (what and why, requirements, acceptance criteria). Optional `design.md` (how: endpoints, components, tables touched). Reviewed by the other developer, approved by Jose.
2. **Tasks**: Claude Code drafts `tasks.md` from the spec (small, ordered, each ≤ ~1 PR, each lists the requirement IDs it covers and its test). Human reviews.
3. **Implement**: one task per PR (`feat/<req-id>-<slug>`). Prompt Claude Code with: "Implement task N of specs/features/M05-tutoring/tasks.md. Read CLAUDE.md and the spec first."
4. **Close**: when all acceptance criteria have passing tests, mark the feature `Status: Done` in spec.md.

## Requirement IDs

- System specs: `BE-<AREA>-<nn>`, `FE-<AREA>-<nn>`, `DB-<nn>`.
- Feature specs: `M<module>-R<nn>` for requirements, `M<module>-AC<nn>` for acceptance criteria. Cross-cutting feature specs use `X<nn>-R<nn>` and `X<nn>-AC<nn>`.
- IDs are never reused or renumbered; deleted requirements are struck through.
- Tests reference IDs in their names: `it('M6-AC03 grades a photo answer with per-step feedback', ...)`.

## Writing requirements

Use EARS-style sentences so they are testable:

- Ubiquitous: "The system shall store answer keys only in `question_keys`."
- Event: "When a student fails a verification for the 3rd approach, the system shall mark the pillar `needs_reinforcement` and notify the guardian."
- State: "While a session is `active`, the system shall persist the engine state after each turn."
- Unwanted: "If the Claude API is unavailable, the system shall show a retry message and retry automatically up to 3 times."
- Optional: "Where the guardian registered interests, the tutor shall use them in examples."

## Ownership

| Path | Owner | Review needed from |
|---|---|---|
| `specs/frontend.md`, `apps/app`, `apps/admin` | Developer A | B on contract use |
| `specs/backend.md`, `specs/database.md`, `apps/api`, `packages/{ai,engine,db,calendar}`, `supabase/` | Developer B | A on contract changes |
| `packages/contracts`, `CLAUDE.md`, `specs/README.md` | Both | Both |

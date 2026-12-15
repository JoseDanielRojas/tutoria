# M12 Admin panel: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Admin endpoints. In review: JoseDanielRojas/tutoria#18. Until merged, tasks use mocks validated by the #18 schemas.
- [ ] 0b. **[B]** `aal2` on `/v1/admin/*`, names out of the list, masked emails + logged reveal, families search/filter, subjects list, pillars 3-6, optional summary numbers (see spec *Dependencies*).
- [ ] 0c. Approval to scaffold `apps/admin` with Next.js, Tailwind and shadcn/ui (decided in `docs/01-stack-recommendation.md`; packages listed in the PR before installing).

## Tasks
- [ ] 1. Scaffold `apps/admin`: Next.js App Router, Tailwind tokens, Geist via `next/font`, `FrankieMark`, `AdminShell`, i18n `admin.*`, logger with scrubbing — covers M12-R02, R13, R15, test: component (shell) + logger (M12-AC10).
- [ ] 2. Sign-in with password and TOTP (enroll, verify), admin gate, idle sign-out — covers M12-R01, R14, test: component (M12-AC01, M12-AC02).
- [ ] 3. API client, mocks (`src/api/mocks/m12.ts`) and pure functions (`budgetState`, `projectMonth`, `shortId`, `maskEmail`, `alertTrail`) — covers M12-R03, R07, test: `src/lib/*.test.ts` (M12-AC04, M12-AC09).
- [ ] 4. Families list and family detail (audit banner, masked emails, reveal) — covers M12-R03..R06, test: component (M12-AC03, M12-AC05).
- [ ] 5. AI usage and budgets — covers M12-R07, R08, test: component.
- [ ] 6. Safety queue, hidden excerpt, mark reviewed — covers M12-R09..R11, test: component (M12-AC06, M12-AC07).
- [ ] 7. Curriculum editor with ordered pillars — covers M12-R12, test: component (M12-AC08).
- [ ] 8. States, narrow-window notice and privacy pass — covers M12-R14, R15, test: component + logger scrubbing (M12-AC10).

# M01b Student's own profile: frontend design

Companion to `spec.md`. Server facts checked on JoseDanielRojas/tutoria#81 (`efbf3ed`); app facts on `feat/X01-R11-tutor-avatar`.

## Approaches considered

**Where it opens**
- **A. From the student's animal in Hoy (chosen).** Known from streaming apps, and it leaves the four tabs of FE-NAV-03 as they are.
- B. A fifth tab. Always visible, for something used a few times.

**How the student's changes reach the server**
- **A. Their own route with four fields (chosen).** What a child can change is written in the contract and easy to test.
- B. Open `PATCH /v1/students/:id` to students and filter fields by role. One route less, but a mistake in the filter would let a child change their grade or birth date.
- C. Keep it on the device. No server work, but the tutor would not know the interests and each device would differ.

**Read-aloud**
- **A. One value on the server (chosen).**
- B. Today's value on the device. Works offline, but the guardian cannot see it and a new tablet starts over.

## API

| Need | Call | Query key |
|---|---|---|
| The student | `GET /v1/me` → `StudentMe` | `['me']` (shared) |
| Change | `PATCH /v1/me/student` (new; name already proposed in X01, B1) | updates `['me']` |

Proposed contract, in `packages/contracts/src/m1` (both developers review it):

```ts
export const TutorStyle = z.enum(['friendly', 'dynamic']);

/** What a student can change about themself. Nothing else is accepted. */
export const UpdateMyStudentRequest = z
  .object({
    avatar: AvatarId,
    interests: StudentInterests,
    tutorStyle: TutorStyle,
    readAloud: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Empty update');
```

`Student` gains `tutorStyle: TutorStyle` and `readAloud: z.boolean().nullable()`, where null means that nobody has chosen, so the default by grade applies and changes with it. `UpdateStudentRequest` (guardian) gains both too. The route returns the updated `StudentMe`.

## Data

Two columns in `students`: `tutor_style` (X01, B1) and `read_aloud boolean null`. For Developer B: guardians and students use the same database role, and column permissions are per role. An `update` policy for students on `students` would therefore open every column a guardian can change, so the limit to four fields has to be somewhere else too, not only in the route. The RLS test should cover a student who tries to change their own grade, and a sibling.

## Engine / AI

No engine change. New interests reach new classes and questions; those already written stay as they are. The wording of each Frankie is B2 of X01 and needs evals, which cost money.

## UI

| Screen | Route | Notes |
|---|---|---|
| Mi perfil | `student/(tabs)/profile/index.tsx` | hidden from the tab bar, which stays visible |
| Elige tu animal | `student/(tabs)/profile/animal.tsx` | radio group |
| Lo que te gusta | `student/(tabs)/profile/interests.tsx` | up to 3 |
| Lo que Frankie sabe de ti | `student/(tabs)/profile/about.tsx` | text only, works offline |

Phone: one column. Tablet and desktop: Frankie on the left, «Tus cosas» on the right.

**Pure functions** (`src/features/student-profile/`), each with unit tests:
- `toggleInterest(current, id)`: new list, or the reason it cannot change (`max`, `min`). Kept interests keep their order.
- `readAloudFor(student)`: the choice, or the default by grade. Replaces the device lookup of M05.
- `changeQueue`: sends changes one at a time and rolls back only the field that failed.

**Reused:** `AvatarGrid`, `StudentAvatar` and the interest options (M01), `TutorStylePicker` and `TutorAvatar` (X01). **New:** `ProfileRow`, `AboutMeText`.

**Moving read-aloud from the device:** on the first start with the new field, if the server has null and the device has a value, the app sends it once and deletes the local copy.

**Change profile:** stop speech, forget the chosen student, clear the query cache, then open the picker with a flag that turns off the skip of M01-R26.

## Copy samples (es-CR, «tú», drafts for Jose)

- «Mi perfil» · «Tu Frankie» · «Amigable: calmado y cercano» · «Dinámico: con más energía» · «Es el que te da las clases. Puedes cambiarlo cuando quieras.»
- «Elige tu animal» · «Guardado» · «No se pudo guardar. Inténtalo de nuevo.»
- «Elige de 1 a 3. Frankie los usa en tus ejemplos y en los dibujos de tus temas.» · «Ya elegiste 3. Quita uno para cambiarlo.» · «Deja al menos uno.»
- «Leer en voz alta» · «Frankie lee los títulos y lo que te dice en clase.»
- «Tu nombre, tu grado y tu horario los cambia tu encargado.» · «Cambiar de perfil»
- «Sin conexión. Podrás hacer cambios cuando vuelva.»

**Lo que Frankie sabe de ti** (privacy text, Open question 2)
- «Lo que guarda»: «Tu nombre, tu cumpleaños, tu grado y tu escuela.» · «Lo que te gusta.» · «Las fotos de tus libros y cuadernos.» · «Tus clases y tus respuestas.»
- «Quién lo ve»: «Tu encargado puede ver tus clases y cómo te va, y recibe un aviso cuando empiezas y terminas de estudiar. Si quieres borrar algo, pídeselo.»
- «Lo que es mejor no contar»: «Tu dirección, tu teléfono y tus contraseñas. Frankie no los necesita para estudiar contigo.»

## Risks

- **Without the new route nothing can be saved.** The screens can be built with mocks; they are not released with changes kept only on the device.
- **Changing interests often** redraws every cover, so a child may not recognize a topic by its picture. The title is always there. If it confuses children in the pilot, the cover can be fixed per topic on the server (B5 of X01).
- **The privacy text can go out of date.** It is reviewed whenever the privacy policy changes, and lives in `packages/i18n` like the rest.

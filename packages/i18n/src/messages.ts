// Server-generated user-facing text (tutor protocol messages, notifications). Spanish first.
// The safety protocol text is a reviewed static template (BE-SAF-02): never model-generated.
// Changing it needs review by both developers and whoever approves child-safety wording.
import { DEFAULT_LOCALE, type Locale } from './locales.ts';

const ES = {
  /** BE-SAF-02: approved protocol message (warm, help resources, no investigation). */
  'tutor.safety.protocol':
    'Gracias por contarme cómo te sientes. Lo que sientes es importante y no tienes que pasarlo solo o sola. ' +
    'Habla con una persona adulta de confianza, como tu mamá, tu papá, tu encargado o alguien de tu escuela. ' +
    'Si necesitas ayuda ahora, puedes llamar gratis a la línea del PANI al 1147 o al 911. ' +
    'Ya le avisamos a tu familia para que te pueda acompañar.',
  /** BE-SAF-03 */
  'tutor.safety.personalData':
    'Recuerda no compartir datos personales aquí, como tu dirección, tu teléfono o el nombre de tu escuela. ¡Sigamos con la lección!',
  /** BE-SAF-04: neutral redirect after a refused model turn. */
  'tutor.refusal.redirect': 'Mejor sigamos con la lección. ¿Seguimos con el tema de hoy?',
  'tutor.grading.correct': '¡Muy bien! Tu respuesta es correcta.',
  'tutor.grading.partial': 'Vas por buen camino, pero tu respuesta no está completa.',
  'tutor.grading.incorrect': 'Todavía no es la respuesta correcta. ¡Revisémosla juntos!',
  'tutor.summary.achievement': 'Entendiste {understood} de {total} pilares de este tema.',
  'tutor.summary.nextStep.assessment':
    'Ya puedes hacer una práctica del tema para comprobar lo que aprendiste.',
  'tutor.summary.nextStep.reinforce': 'Repasemos los pilares que te costaron antes de la práctica.',
  'tutor.summary.nextStep.continue': 'En la próxima sesión seguimos con los pilares que faltan.',
  'notifications.pillarToReinforce.title': 'Un tema para reforzar',
  'notifications.pillarToReinforce.body': '{student} necesita reforzar: {objective}.',
  'notifications.safety.title': 'Aviso importante sobre {student}',
  'notifications.safety.body':
    'TutorIA detectó un mensaje que conviene revisar. Abra la app para ver la alerta.',
  'notifications.tutorNote.title': 'Nota del tutor sobre {student}',
} as const;

export type MessageKey = keyof typeof ES;

const EN: Record<MessageKey, string> = {
  'tutor.safety.protocol':
    'Thank you for telling me how you feel. What you feel matters and you do not have to go through it alone. ' +
    'Talk to an adult you trust, like a parent, your guardian or someone at your school. ' +
    'If you need help now, you can call the PANI line for free at 1147 or 911. ' +
    'We have let your family know so they can be with you.',
  'tutor.safety.personalData':
    'Remember not to share personal data here, like your address, phone number or school name. Let us continue with the lesson!',
  'tutor.refusal.redirect': 'Let us get back to the lesson. Shall we continue with today’s topic?',
  'tutor.grading.correct': 'Well done! Your answer is correct.',
  'tutor.grading.partial': 'You are on the right track, but your answer is not complete.',
  'tutor.grading.incorrect': 'That is not the right answer yet. Let us review it together!',
  'tutor.summary.achievement': 'You understood {understood} of {total} pillars of this topic.',
  'tutor.summary.nextStep.assessment': 'You can now take a practice test on this topic.',
  'tutor.summary.nextStep.reinforce':
    'Let us review the pillars that were hard before the practice.',
  'tutor.summary.nextStep.continue': 'Next session we continue with the remaining pillars.',
  'notifications.pillarToReinforce.title': 'A topic to reinforce',
  'notifications.pillarToReinforce.body': '{student} needs to reinforce: {objective}.',
  'notifications.safety.title': 'Important notice about {student}',
  'notifications.safety.body':
    'TutorIA detected a message worth reviewing. Open the app to see the alert.',
  'notifications.tutorNote.title': 'Tutor note about {student}',
};

const CATALOGS: Record<Locale, Record<MessageKey, string>> = { 'es-CR': ES, en: EN };

/** Resolves a locale tag (`es-CR`, `es`, `en-US`...) to a supported catalog. */
export function resolveLocale(tag: string | null | undefined): Locale {
  if (tag === 'en' || tag?.startsWith('en-')) return 'en';
  return DEFAULT_LOCALE;
}

/** Text for `key` with `{name}` placeholders replaced. Unknown placeholders are left as is. */
export function translate(
  key: MessageKey,
  params: Readonly<Record<string, string | number>> = {},
  locale: Locale = DEFAULT_LOCALE,
): string {
  return CATALOGS[locale][key].replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

import type { ConsentType, LegalDocument } from '@tutoria/contracts';

/**
 * Current legal document versions [BE-AUTH-08]. A consent is valid only for the current version;
 * bumping a version here makes every consent of that type pending again (re-acceptance).
 * Changing a version or a URL needs legal review.
 */
export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [
  { type: 'terms', version: '1.0', url: 'https://tutoria.app/legal/terminos/1.0' },
  { type: 'privacy_policy', version: '1.0', url: 'https://tutoria.app/legal/privacidad/1.0' },
  { type: 'minor_profile', version: '1.0', url: 'https://tutoria.app/legal/perfil-menor/1.0' },
  { type: 'ai_processing', version: '1.0', url: 'https://tutoria.app/legal/uso-ia/1.0' },
  { type: 'calendar_access', version: '1.0', url: 'https://tutoria.app/legal/calendario/1.0' },
  { type: 'email_access', version: '1.0', url: 'https://tutoria.app/legal/correo/1.0' },
];

export function currentVersion(type: ConsentType): string {
  const doc = LEGAL_DOCUMENTS.find((d) => d.type === type);
  if (!doc) throw new Error(`No legal document for ${type}`);
  return doc.version;
}

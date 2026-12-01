import { createI18n } from '@tutoria/i18n';
import { initReactI18next } from 'react-i18next';

// One instance for the app. Locale switching (es-CR / en) comes with the settings screen.
export const i18n = createI18n('es-CR', [initReactI18next]);

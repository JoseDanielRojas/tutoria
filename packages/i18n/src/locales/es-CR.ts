// UI strings in Spanish (Costa Rica). Students are addressed with "tú", guardians with "usted".
export const esCR = {
  app: {
    name: 'Frankie TutorIA',
  },
  common: {
    loading: 'Cargando…',
    retry: 'Reintentar',
    offline: 'Sin conexión. Revisa tu internet.',
    error: 'Algo salió mal. Intenta otra vez.',
    soon: 'Pronto',
    back: 'Volver',
  },
  nav: {
    student: {
      today: 'Hoy',
      subjects: 'Materias',
      plan: 'Plan',
      achievements: 'Logros',
    },
    guardian: {
      home: 'Inicio',
      calendar: 'Calendario',
      material: 'Material',
      plan: 'Plan',
      reports: 'Reportes',
      settings: 'Ajustes',
    },
    a11y: {
      main: 'Navegación principal',
    },
  },
  auth: {
    welcomeTitle: 'Un tutor con IA para su familia',
    welcomeBody: 'Clases y repasos hechos con el material de su hijo o hija.',
    createAccount: 'Crear cuenta',
    haveAccount: 'Ya tengo cuenta',
  },
  placeholder: {
    body: 'Esta pantalla se construye en su propia tarea.',
  },
  shell: {
    studentPreview: 'Ver modo estudiante (desarrollo)',
  },
} as const;

export type Messages = typeof esCR;

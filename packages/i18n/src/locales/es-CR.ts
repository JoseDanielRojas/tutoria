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
    signIn: {
      title: 'Iniciar sesión',
      submit: 'Entrar',
      magicLink: 'Enviarme un enlace para entrar',
      switch: '¿No tiene cuenta? Crear una',
    },
    signUp: {
      title: 'Crear su cuenta',
      body: 'Usted crea la cuenta de la familia. Después agrega a sus hijos.',
      submit: 'Crear cuenta',
      switch: '¿Ya tiene cuenta? Iniciar sesión',
    },
    fields: {
      email: 'Correo electrónico',
      password: 'Contraseña',
      passwordHint: 'Mínimo {{count}} caracteres',
      showPassword: 'Mostrar contraseña',
      hidePassword: 'Ocultar contraseña',
    },
    providers: {
      google: 'Continuar con Google',
      apple: 'Continuar con Apple',
      divider: 'o con su correo',
    },
    checkEmail: {
      title: 'Revise su correo',
      magicLink: 'Le enviamos un enlace para entrar a {{email}}. Ábralo en este dispositivo.',
      confirm: 'Le enviamos un enlace para confirmar su cuenta a {{email}}.',
    },
    callback: {
      loading: 'Entrando…',
      retry: 'Volver a iniciar sesión',
    },
    errors: {
      emailRequired: 'Escriba un correo electrónico válido.',
      passwordRequired: 'Escriba su contraseña.',
      invalidCredentials: 'El correo o la contraseña no son correctos.',
      emailTaken: 'Ya existe una cuenta con ese correo. Inicie sesión.',
      weakPassword: 'La contraseña debe tener al menos {{count}} caracteres.',
      invalidEmail: 'Revise el correo electrónico.',
      rateLimited: 'Demasiados intentos. Espere un momento y vuelva a intentarlo.',
      linkInvalid: 'El enlace no es válido o ya venció. Pida uno nuevo.',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unavailable: 'El inicio de sesión no está disponible en este momento.',
      unknown: 'Algo salió mal. Vuelva a intentarlo.',
    },
  },
  onboarding: {
    progress: 'Paso {{current}} de {{total}}: {{step}}',
    steps: {
      account: 'Cuenta',
      family: 'Familia',
      consents: 'Permisos',
      student: 'Estudiante',
    },
    back: 'Atrás',
    continue: 'Continuar',
    family: {
      title: 'Su familia',
      body: 'Así aparecerá su familia en Frankie TutorIA.',
      nameLabel: 'Nombre de la familia',
      nameHint: 'Por ejemplo: Familia Rojas',
      nameRequired: 'Escriba el nombre de su familia.',
      timezoneLabel: 'Zona horaria',
      timezoneHint: 'La usamos para el plan de estudio y las horas de descanso.',
      changeTimezone: 'Cambiar',
      timezones: {
        costaRica: 'Costa Rica',
        panama: 'Panamá',
        nicaragua: 'Nicaragua',
        honduras: 'Honduras',
        elSalvador: 'El Salvador',
        guatemala: 'Guatemala',
        mexicoCity: 'México (Ciudad de México)',
        bogota: 'Colombia',
        newYork: 'Estados Unidos (hora del Este)',
        losAngeles: 'Estados Unidos (hora del Pacífico)',
        madrid: 'España',
      },
    },
    consents: {
      title: 'Permisos de la cuenta',
      body: 'Lea y acepte cada documento para crear la cuenta de su familia.',
      version: 'v{{version}}',
      readFull: 'Leer completo',
      readFullHint: 'Abre el documento completo',
      loadError: 'No pudimos cargar los documentos.',
      // DRAFT: summaries pending review by Jose (product owner) and legal counsel.
      documents: {
        terms: {
          title: 'Términos y condiciones',
          summary:
            'Frankie TutorIA es un tutor de apoyo para estudiar en casa. Usted administra la cuenta de su familia y los perfiles de sus hijos, y puede cerrarla cuando quiera.',
          accept: 'Acepto los términos y condiciones',
        },
        privacyPolicy: {
          title: 'Política de privacidad',
          summary:
            'Guardamos solo lo necesario para las clases: el nombre o apodo de cada estudiante, su grado y las fotos del material que usted suba. Las fotos son privadas y usted puede borrar los datos de su familia cuando quiera.',
          accept: 'Acepto la política de privacidad',
        },
      },
    },
    student: {
      title: 'Primer estudiante',
    },
  },
  studentMode: {
    pickProfile: '¿Quién va a estudiar?',
  },
  placeholder: {
    body: 'Esta pantalla se construye en su propia tarea.',
  },
  shell: {
    studentPreview: 'Ver modo estudiante (desarrollo)',
  },
} as const;

export type Messages = typeof esCR;

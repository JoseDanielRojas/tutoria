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
      body: 'Cuéntenos sobre su hijo o hija. Después puede agregar más estudiantes.',
    },
    done: {
      title: 'Todo listo para la primera clase de {{name}}',
      body: 'Puede empezar ahora en este teléfono o después desde el inicio.',
      startHere: 'Empezar la primera clase en este teléfono',
      startHereHint: 'Abre el modo estudiante en este dispositivo',
      goHome: 'Ir al inicio',
    },
  },
  studentForm: {
    sections: {
      who: 'Quién es',
      studies: 'Qué estudia',
      likes: 'Lo que le gusta',
      learns: 'Cómo aprende mejor',
    },
    name: {
      label: 'Nombre o apodo',
      hint: 'Solo nombre o apodo, sin apellidos.',
      required: 'Escriba el nombre o apodo.',
    },
    birthDate: {
      label: 'Fecha de nacimiento',
      required: 'Elija la fecha de nacimiento.',
    },
    grade: {
      label: 'Grado',
      option: '{{grade}}.º',
      optionLong: '{{grade}}.º grado',
      required: 'Elija el grado.',
    },
    level: {
      label: 'Nivel',
      hint: 'Lo elegimos según el grado. Puede cambiarlo.',
      primary: 'Primaria',
      secondary: 'Secundaria',
      advanced: 'Avanzado',
    },
    language: {
      label: 'Idioma principal',
      es: 'Español',
      en: 'Inglés',
    },
    subjects: {
      label: 'Materias',
      hint: 'Elija las materias en las que le vamos a ayudar.',
    },
    preferences: {
      moreExamples: 'Más ejemplos',
      moreVisual: 'Más visual',
      shortSessions: 'Sesiones cortas',
    },
    review: 'Revise los datos marcados.',
    school: {
      manualRequired: 'Escriba el nombre de la escuela o vuelva a buscar en la lista.',
      label: 'Escuela o colegio',
      hint: 'Escriba al menos 2 letras del nombre.',
      results: 'Resultados de la búsqueda',
      searching: 'Buscando…',
      noResults: 'No encontramos escuelas con ese nombre.',
      searchError: 'No pudimos buscar en este momento. Puede escribir el nombre usted.',
      notListed: 'No está en la lista',
      notListedHint: 'Escribir el nombre de la escuela',
      manualLabel: 'Nombre de la escuela o colegio',
      manualHint: 'Escríbalo como lo conoce su familia.',
      searchAgain: 'Buscar en la lista',
      change: 'Cambiar',
      changeHint: 'Elegir otra escuela',
    },
    interests: {
      label: 'Lo que le gusta',
      hint: 'Elija de 1 a 3. Usamos sus gustos para las portadas y los ejemplos de las clases.',
      max: 'Elija hasta 3',
      required: 'Elija al menos un gusto.',
      otherLabel: 'Otro gusto (opcional)',
      otherHint: 'Solo lo usamos en los ejemplos de las clases.',
    },
    avatar: {
      label: 'Su avatar',
      option: 'Avatar {{number}}',
      named: 'Avatar {{number}} de {{name}}',
      required: 'Elija un avatar.',
    },
    pin: {
      title: 'Su PIN',
      hint: 'Lo usará para entrar en modo estudiante. De 4 a 6 números.',
      label: 'PIN',
      confirmLabel: 'Repita el PIN',
      format: 'Use de 4 a 6 números.',
      mismatch: 'Los dos PIN no coinciden.',
      show: 'Mostrar PIN',
      hide: 'Ocultar PIN',
      invalid: 'Revise el PIN.',
    },
  },
  studentConsents: {
    title: 'Autorizaciones',
    body: 'Necesitamos su permiso para crear el perfil y preparar las clases.',
    loadError: 'No pudimos cargar las autorizaciones.',
    nameFallback: 'su hijo o hija',
    // DRAFT: summaries pending review by Jose (product owner) and legal counsel.
    documents: {
      minorProfile: {
        title: 'Perfil de menor de edad',
        summary:
          'Autorizo a Frankie TutorIA a crear el perfil de {{name}} con su nombre o apodo, fecha de nacimiento, grado y gustos. Usted puede borrarlo cuando quiera.',
        accept: 'Autorizo el perfil de {{name}}',
      },
      aiProcessing: {
        title: 'Uso de inteligencia artificial',
        summary:
          'Frankie TutorIA usa inteligencia artificial para preparar las clases de {{name}} con las fotos de su material. No usamos sus datos para entrenar modelos.',
        accept: 'Autorizo el uso de IA en las clases de {{name}}',
      },
    },
  },
  setupChecklist: {
    title: 'Completa la configuración',
    progress: '{{done}} de {{total}} listo',
    hide: 'Ocultar',
    hideHint: 'Puede volver a mostrarla desde Ajustes',
    items: {
      availability: 'Horario de estudio',
      calendar: 'Calendario escolar',
      studentMode: 'Modo estudiante en un dispositivo',
      notifications: 'Notificaciones',
    },
    states: {
      done: 'Listo',
      pending: 'Pendiente',
      soon: 'Pronto',
    },
    loadError: 'No pudimos cargar la configuración.',
    notificationsDenied:
      'Las notificaciones siguen apagadas. Puede activarlas en los ajustes del teléfono.',
    notificationsError: 'No pudimos activar las notificaciones. Intente otra vez.',
  },
  // DRAFT: Ajustes copy pending review by Jose (product owner).
  guardianSettings: {
    students: 'Estudiantes',
    studentsError: 'No pudimos cargar los estudiantes.',
    addStudent: 'Agregar estudiante',
    devices: 'Dispositivos',
    devicesHint: 'Dónde está activo el modo estudiante',
    consents: 'Autorizaciones',
    consentsHint: 'Lo que usted autorizó para su familia',
    guardianPin: 'PIN de encargado',
    guardianPinHint: 'Para salir del modo estudiante',
    setup: 'Configuración inicial',
    setupHint: 'Vuelve a mostrar la lista en el inicio',
  },
  // DRAFT: copy pending review by Jose (product owner).
  studentEdit: {
    title: 'Estudiante',
    catalogSchool: 'La escuela guardada',
    save: 'Guardar cambios',
    saved: 'Cambios guardados.',
    loadError: 'No pudimos cargar los datos del estudiante.',
    notFound: 'Este estudiante ya no está en su familia.',
    pin: {
      title: 'PIN de {{name}}',
      hint: 'Escriba el PIN nuevo dos veces. {{name}} lo usará la próxima vez que entre al modo estudiante.',
      action: 'Cambiar PIN',
      changed: 'Listo: el PIN de {{name}} cambió.',
    },
    errors: {
      validation: 'Revise los datos e intente otra vez.',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos guardar los cambios. Intente otra vez.',
    },
  },
  devices: {
    title: 'Dispositivos',
    body: 'Los teléfonos, tabletas y navegadores donde activó el modo estudiante.',
    platform: {
      ios: 'iPhone o iPad',
      android: 'Android',
      web: 'Navegador web',
    },
    pairedOn: 'Vinculado el {{date}}',
    lastSeen: 'Última vez: {{date}}',
    neverSeen: 'Última vez: todavía no se ha usado',
    revokedOn: 'Desvinculado el {{date}}',
    revokedTitle: 'Desvinculados',
    revoke: 'Desvincular',
    revokeLabel: 'Desvincular {{name}}',
    confirm: {
      title: '¿Desvincular «{{name}}»?',
      message:
        'Sus hijos ya no podrán entrar al modo estudiante desde ese dispositivo. Para usarlo otra vez, tendrá que activar el modo estudiante de nuevo.',
      action: 'Desvincular',
      cancel: 'Cancelar',
    },
    empty: 'Ningún dispositivo tiene el modo estudiante todavía.',
    errors: {
      load: 'No pudimos cargar los dispositivos.',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos desvincular el dispositivo. Intente otra vez.',
    },
  },
  guardianStudents: {
    new: {
      title: 'Nuevo estudiante',
      save: 'Guardar',
    },
  },
  dateField: {
    choose: 'Elegir fecha',
    hint: 'Abre el calendario',
    done: 'Listo',
  },
  // Labels for INTEREST_IDS (contract). `chip` names the interest on a cover ("con fútbol").
  interests: {
    soccer: { label: 'Fútbol', chip: 'con fútbol' },
    animals: { label: 'Animales', chip: 'con animales' },
    space: { label: 'El espacio', chip: 'con el espacio' },
    dinosaurs: { label: 'Dinosaurios', chip: 'con dinosaurios' },
    music: { label: 'Música', chip: 'con música' },
    art: { label: 'Dibujo y arte', chip: 'con arte' },
    'video-games': { label: 'Videojuegos', chip: 'con videojuegos' },
    cooking: { label: 'Cocina', chip: 'con cocina' },
    nature: { label: 'Naturaleza', chip: 'con naturaleza' },
    robots: { label: 'Robots y tecnología', chip: 'con robots' },
    dance: { label: 'Baile', chip: 'con baile' },
    superheroes: { label: 'Superhéroes', chip: 'con superhéroes' },
  },
  studentMode: {
    pickProfile: '¿Quién va a estudiar?',
    setup: 'Modo estudiante',
    exit: 'Salir del modo estudiante',
  },
  // Full-screen states (M01-R14, M01-R16). Students read them: "tú" (M01-R17).
  // DRAFT: copy pending review by Jose (product owner).
  unlinked: {
    title: 'Este dispositivo ya no está vinculado a la familia.',
    body: 'Pídele a tu encargado que entre con su cuenta para activar otra vez el modo estudiante.',
    action: 'Entrar como encargado',
  },
  studentBlocked: {
    title: 'Pídele a tu encargado que revise Frankie TutorIA',
    body: 'Hay algo que tu encargado tiene que aprobar antes de que sigas con tus clases.',
    action: 'Cambiar de perfil',
  },
  // Student-facing copy: "tú" (M01-R17). DRAFT: pending review by Jose (product owner).
  studentPicker: {
    guardianMode: 'Modo encargado',
    chooseHint: 'Abre el teclado para escribir tu PIN',
    empty: 'Todavía no hay estudiantes en esta familia. Pídele a tu encargado que agregue uno.',
    errors: {
      offline: 'Parece que no hay internet. Intenta otra vez.',
      unknown: 'Algo salió mal. Intenta otra vez.',
    },
  },
  pinPad: {
    title: 'Hola, {{name}}',
    instruction: 'Escribe tu PIN y toca Entrar.',
    listen: 'Escuchar',
    back: 'Cambiar de perfil',
    delete: 'Borrar',
    enter: 'Entrar',
    entered_one: '{{count}} número escrito',
    entered_other: '{{count}} números escritos',
    errors: {
      incorrect: 'Ese no es tu PIN. Intenta otra vez.',
      locked_one: 'Espera {{count}} minuto y vuelve a intentar.',
      locked_other: 'Espera {{count}} minutos y vuelve a intentar.',
      studentPinMissing: 'Pídele a tu encargado que te ponga un PIN.',
      offline: 'Parece que no hay internet. Intenta otra vez.',
      unknown: 'Algo salió mal. Intenta otra vez.',
    },
  },
  // DRAFT: copy pending review by Jose (product owner).
  studentModeSetup: {
    title: 'Modo estudiante en este dispositivo',
    body: 'Aquí sus hijos entran a sus clases con su propio PIN. Para volver al modo encargado se pedirá su PIN de encargado.',
    loadError: 'No pudimos preparar el modo estudiante.',
    pin: {
      title: 'Su PIN de encargado',
      hint: 'Para que solo usted pueda salir del modo estudiante. De 4 a 6 números.',
    },
    deviceName: {
      label: 'Nombre de este dispositivo',
      hint: 'Lo verá en Ajustes, en la lista de dispositivos.',
      required: 'Escriba un nombre para este dispositivo.',
      fallback: {
        ios: 'iPhone o iPad',
        android: 'Teléfono Android',
        web: 'Navegador web',
      },
    },
    activate: 'Activar modo estudiante',
    notNow: 'Ahora no',
    errors: {
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos activar el modo estudiante. Intente otra vez.',
      pinMissing: 'Primero cree su PIN de encargado.',
    },
  },
  // Guardian exit from student mode (M01-R13). DRAFT: copy pending review by Jose (product owner).
  guardianExit: {
    back: 'Volver',
    title: 'PIN de encargado',
    body: 'Ingrese su PIN de encargado para salir del modo estudiante.',
    forgot: 'Olvidé mi PIN',
    errors: {
      incorrect_one: 'PIN incorrecto. Le queda {{count}} intento.',
      incorrect_other: 'PIN incorrecto. Le quedan {{count}} intentos.',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos revisar el PIN. Intente otra vez.',
    },
  },
  // DRAFT: copy pending review by Jose (product owner).
  guardianPinChange: {
    title: 'PIN de encargado',
    body: 'Lo usa para salir del modo estudiante en los dispositivos de la familia. Al cambiarlo, el PIN anterior deja de funcionar.',
    current: 'PIN actual',
    new: {
      title: 'PIN nuevo',
      hint: 'De 4 a 6 números.',
    },
    save: 'Guardar PIN',
    changed: 'Listo: su PIN cambió. Úselo la próxima vez que salga del modo estudiante.',
    errors: {
      locked_one: 'Demasiados intentos. Espere {{count}} minuto o use «Olvidé mi PIN».',
      locked_other: 'Demasiados intentos. Espere {{count}} minutos o use «Olvidé mi PIN».',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos guardar el PIN. Intente otra vez.',
    },
  },
  guardianReauth: {
    forgot: {
      title: 'Inicie sesión para crear un PIN nuevo',
      body: 'Por seguridad, confirme que es usted con su cuenta. Después creará un PIN de encargado nuevo.',
    },
    locked: {
      title: 'Demasiados intentos',
      body: 'Se escribió un PIN incorrecto 5 veces. Por seguridad, inicie sesión con su cuenta y cree un PIN de encargado nuevo.',
    },
    session: {
      title: 'Inicie sesión de nuevo',
      body: 'Su sesión terminó. Inicie sesión con su cuenta para volver al modo encargado.',
    },
    recentAuth: {
      title: 'Inicie sesión otra vez',
      body: 'Pasaron más de 5 minutos desde que inició sesión. Por seguridad, inicie sesión otra vez para crear su PIN nuevo.',
    },
  },
  guardianPinReset: {
    title: 'Cree un PIN de encargado nuevo',
    body: 'Lo usará para salir del modo estudiante en los dispositivos de la familia. El PIN anterior deja de funcionar.',
    pin: {
      title: 'Su PIN nuevo',
      hint: 'De 4 a 6 números.',
    },
    save: 'Guardar PIN',
    errors: {
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos guardar el PIN. Intente otra vez.',
    },
  },
  // DRAFT: pending review by Jose (product owner) and legal counsel, mainly the consequences.
  guardianConsents: {
    title: 'Autorizaciones',
    body: 'Lo que usted autorizó para su familia y para cada estudiante. Puede retirarlo o volver a darlo cuando quiera.',
    required: 'Para seguir con las clases, revise esta autorización: {{consent}}.',
    requiredFor: 'Para que {{name}} siga con las clases, revise esta autorización: {{consent}}.',
    account: 'Cuenta de la familia',
    status: {
      granted: 'Aceptada el {{date}} · versión {{version}}',
      outdated: 'Hay una versión nueva ({{version}}). Revísela y acéptela para seguir.',
      revoked: 'Retirada el {{date}}',
      missing: 'Todavía no se ha aceptado',
    },
    grant: {
      outdated: 'Aceptar la versión nueva',
      revoked: 'Aceptar de nuevo',
      missing: 'Aceptar',
    },
    revoke: 'Retirar',
    actionLabel: '{{action}}: {{consent}}',
    actionLabelFor: '{{action}}: {{consent}} de {{name}}',
    confirm: {
      title: '¿Retirar «{{consent}}»?',
      account: 'Sus hijos no podrán tener clases hasta que la vuelva a aceptar.',
      student: '{{name}} no podrá tener clases hasta que la vuelva a autorizar.',
      action: 'Retirar',
      cancel: 'Cancelar',
    },
    errors: {
      load: 'No pudimos cargar las autorizaciones.',
      outdated: 'Este documento cambió. Revise la versión nueva.',
      offline: 'Sin conexión. Revise su internet y vuelva a intentarlo.',
      unknown: 'No pudimos guardar el cambio. Intente otra vez.',
    },
  },
  studentModeReturn: {
    title: 'Este dispositivo tiene el modo estudiante',
    body: 'Está en modo encargado. Cuando termine, vuelva al modo estudiante para que sus hijos puedan entrar.',
    action: 'Volver al modo estudiante',
  },
  placeholder: {
    body: 'Esta pantalla se construye en su propia tarea.',
  },
  shell: {
    studentPreview: 'Ver modo estudiante (desarrollo)',
  },
} as const;

export type Messages = typeof esCR;

import type { Messages } from './es-CR.ts';

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

// English is kept ready (scope §11); every key must exist in es-CR first.
export const en: Shape<Messages> = {
  app: {
    name: 'Frankie TutorIA',
  },
  common: {
    loading: 'Loading…',
    retry: 'Retry',
    offline: 'You are offline. Check your connection.',
    error: 'Something went wrong. Try again.',
    soon: 'Coming soon',
    back: 'Back',
  },
  nav: {
    student: {
      today: 'Today',
      subjects: 'Subjects',
      plan: 'Plan',
      achievements: 'Achievements',
    },
    guardian: {
      home: 'Home',
      calendar: 'Calendar',
      material: 'Material',
      plan: 'Plan',
      reports: 'Reports',
      settings: 'Settings',
    },
    a11y: {
      main: 'Main navigation',
    },
  },
  auth: {
    welcomeTitle: 'An AI tutor for your family',
    welcomeBody: "Lessons and reviews built from your child's own material.",
    createAccount: 'Create account',
    haveAccount: 'I already have an account',
    signIn: {
      title: 'Sign in',
      submit: 'Sign in',
      magicLink: 'Email me a sign-in link',
      switch: 'No account yet? Create one',
    },
    signUp: {
      title: 'Create your account',
      body: 'You create the family account. Then you add your children.',
      submit: 'Create account',
      switch: 'Already have an account? Sign in',
    },
    fields: {
      email: 'Email',
      password: 'Password',
      passwordHint: 'At least {{count}} characters',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
    },
    providers: {
      google: 'Continue with Google',
      apple: 'Continue with Apple',
      divider: 'or with your email',
    },
    checkEmail: {
      title: 'Check your email',
      magicLink: 'We sent a sign-in link to {{email}}. Open it on this device.',
      confirm: 'We sent a link to confirm your account to {{email}}.',
    },
    callback: {
      loading: 'Signing in…',
      retry: 'Back to sign in',
    },
    errors: {
      emailRequired: 'Enter a valid email address.',
      passwordRequired: 'Enter your password.',
      invalidCredentials: 'The email or password is not correct.',
      emailTaken: 'An account with that email already exists. Sign in instead.',
      weakPassword: 'The password must have at least {{count}} characters.',
      invalidEmail: 'Check the email address.',
      rateLimited: 'Too many attempts. Wait a moment and try again.',
      linkInvalid: 'The link is not valid or has expired. Ask for a new one.',
      offline: 'No connection. Check your internet and try again.',
      unavailable: 'Sign-in is not available right now.',
      unknown: 'Something went wrong. Try again.',
    },
  },
  onboarding: {
    progress: 'Step {{current}} of {{total}}: {{step}}',
    steps: {
      account: 'Account',
      family: 'Family',
      consents: 'Consents',
      student: 'Student',
    },
    back: 'Back',
    continue: 'Continue',
    family: {
      title: 'Your family',
      body: 'This is how your family appears in Frankie TutorIA.',
      nameLabel: 'Family name',
      nameHint: 'For example: The Rojas family',
      nameRequired: 'Enter your family name.',
      timezoneLabel: 'Time zone',
      timezoneHint: 'We use it for the study plan and quiet hours.',
      changeTimezone: 'Change',
      timezones: {
        costaRica: 'Costa Rica',
        panama: 'Panama',
        nicaragua: 'Nicaragua',
        honduras: 'Honduras',
        elSalvador: 'El Salvador',
        guatemala: 'Guatemala',
        mexicoCity: 'Mexico (Mexico City)',
        bogota: 'Colombia',
        newYork: 'United States (Eastern time)',
        losAngeles: 'United States (Pacific time)',
        madrid: 'Spain',
      },
    },
    consents: {
      title: 'Account consents',
      body: 'Read and accept each document to create your family account.',
      version: 'v{{version}}',
      readFull: 'Read in full',
      readFullHint: 'Opens the full document',
      loadError: 'We could not load the documents.',
      // DRAFT: summaries pending review by Jose (product owner) and legal counsel.
      documents: {
        terms: {
          title: 'Terms and conditions',
          summary:
            'Frankie TutorIA is a study helper for home. You manage your family account and your children’s profiles, and you can close it whenever you want.',
          accept: 'I accept the terms and conditions',
        },
        privacyPolicy: {
          title: 'Privacy policy',
          summary:
            'We keep only what lessons need: each student’s first name or nickname, their grade and the photos of material you upload. Photos are private and you can delete your family’s data whenever you want.',
          accept: 'I accept the privacy policy',
        },
      },
    },
    student: {
      title: 'First student',
      body: 'Tell us about your child. You can add more students later.',
    },
    done: {
      title: 'All set for {{name}}’s first lesson',
      body: 'You can start now on this phone or later from the home screen.',
      startHere: 'Start the first lesson on this phone',
      startHereHint: 'Opens student mode on this device',
      goHome: 'Go to home',
    },
  },
  studentForm: {
    sections: {
      who: 'Who they are',
      studies: 'What they study',
      likes: 'What they like',
      learns: 'How they learn best',
    },
    name: {
      label: 'Name or nickname',
      hint: 'First name or nickname only, no surnames.',
      required: 'Write the name or nickname.',
    },
    birthDate: {
      label: 'Date of birth',
      required: 'Choose the date of birth.',
    },
    grade: {
      label: 'Grade',
      option: '{{grade}}',
      optionLong: 'Grade {{grade}}',
      required: 'Choose the grade.',
    },
    level: {
      label: 'Level',
      hint: 'We set it from the grade. You can change it.',
      primary: 'Primary',
      secondary: 'Secondary',
      advanced: 'Advanced',
    },
    language: {
      label: 'Main language',
      es: 'Spanish',
      en: 'English',
    },
    subjects: {
      label: 'Subjects',
      hint: 'Choose the subjects we will help with.',
    },
    preferences: {
      moreExamples: 'More examples',
      moreVisual: 'More visual',
      shortSessions: 'Short sessions',
    },
    review: 'Please check the marked fields.',
    school: {
      manualRequired: 'Write the school name or search the list again.',
      label: 'School',
      hint: 'Type at least 2 letters of the name.',
      results: 'Search results',
      searching: 'Searching…',
      noResults: 'We found no schools with that name.',
      searchError: 'We could not search right now. You can type the name yourself.',
      notListed: 'Not in the list',
      notListedHint: 'Type the school name',
      manualLabel: 'School name',
      manualHint: 'Write it the way your family knows it.',
      searchAgain: 'Search the list',
      change: 'Change',
      changeHint: 'Choose another school',
    },
    interests: {
      label: 'What they like',
      hint: 'Choose 1 to 3. We use them for the covers and the examples in lessons.',
      max: 'Choose up to 3',
      required: 'Choose at least one.',
      otherLabel: 'Something else (optional)',
      otherHint: 'We only use it in lesson examples.',
    },
    avatar: {
      label: 'Their avatar',
      option: 'Avatar {{number}}',
      named: 'Avatar {{number}} of {{name}}',
      required: 'Choose an avatar.',
    },
    pin: {
      title: 'Their PIN',
      hint: 'They will use it to enter student mode. 4 to 6 digits.',
      label: 'PIN',
      confirmLabel: 'Repeat the PIN',
      format: 'Use 4 to 6 digits.',
      mismatch: 'The two PINs do not match.',
      show: 'Show PIN',
      hide: 'Hide PIN',
      invalid: 'Check the PIN.',
    },
  },
  studentConsents: {
    title: 'Permissions',
    body: 'We need your permission to create the profile and prepare the lessons.',
    loadError: 'We could not load the permissions.',
    nameFallback: 'your child',
    documents: {
      minorProfile: {
        title: 'Profile of a minor',
        summary:
          'I allow Frankie TutorIA to create the profile of {{name}} with their name or nickname, date of birth, grade and interests. You can delete it at any time.',
        accept: 'I allow the profile of {{name}}',
      },
      aiProcessing: {
        title: 'Use of artificial intelligence',
        summary:
          'Frankie TutorIA uses artificial intelligence to prepare the lessons of {{name}} from photos of their material. We do not use their data to train models.',
        accept: 'I allow AI in the lessons of {{name}}',
      },
    },
  },
  setupChecklist: {
    title: 'Finish setting up',
    progress: '{{done}} of {{total}} done',
    hide: 'Hide',
    hideHint: 'You can show it again from Settings',
    items: {
      availability: 'Study schedule',
      calendar: 'School calendar',
      studentMode: 'Student mode on a device',
      notifications: 'Notifications',
    },
    states: {
      done: 'Done',
      pending: 'To do',
      soon: 'Soon',
    },
    loadError: 'We could not load your setup.',
    notificationsDenied:
      'Notifications are still off. You can turn them on in your phone settings.',
    notificationsError: 'We could not turn on notifications. Please try again.',
  },
  guardianSettings: {
    addStudent: 'Add a student',
    devices: 'Devices',
    devicesHint: 'Where student mode is on',
    consents: 'Permissions',
    consentsHint: 'What you have authorized for your family',
    setup: 'Initial setup',
    setupHint: 'Shows the list on the home screen again',
  },
  devices: {
    title: 'Devices',
    body: 'The phones, tablets and browsers where you turned on student mode.',
    platform: {
      ios: 'iPhone or iPad',
      android: 'Android',
      web: 'Web browser',
    },
    pairedOn: 'Linked on {{date}}',
    lastSeen: 'Last used: {{date}}',
    neverSeen: 'Last used: not used yet',
    revokedOn: 'Unlinked on {{date}}',
    revokedTitle: 'Unlinked',
    revoke: 'Unlink',
    revokeLabel: 'Unlink {{name}}',
    confirm: {
      title: 'Unlink “{{name}}”?',
      message:
        'Your children will no longer be able to enter student mode on that device. To use it again, you will need to turn on student mode again.',
      action: 'Unlink',
      cancel: 'Cancel',
    },
    empty: 'No device has student mode yet.',
    errors: {
      load: 'We could not load the devices.',
      offline: 'No connection. Check your internet and try again.',
      unknown: 'We could not unlink the device. Please try again.',
    },
  },
  guardianStudents: {
    new: {
      title: 'New student',
      save: 'Save',
    },
  },
  dateField: {
    choose: 'Choose a date',
    hint: 'Opens the calendar',
    done: 'Done',
  },
  interests: {
    soccer: { label: 'Soccer', chip: 'with soccer' },
    animals: { label: 'Animals', chip: 'with animals' },
    space: { label: 'Space', chip: 'with space' },
    dinosaurs: { label: 'Dinosaurs', chip: 'with dinosaurs' },
    music: { label: 'Music', chip: 'with music' },
    art: { label: 'Drawing and art', chip: 'with art' },
    'video-games': { label: 'Video games', chip: 'with video games' },
    cooking: { label: 'Cooking', chip: 'with cooking' },
    nature: { label: 'Nature', chip: 'with nature' },
    robots: { label: 'Robots and technology', chip: 'with robots' },
    dance: { label: 'Dance', chip: 'with dance' },
    superheroes: { label: 'Superheroes', chip: 'with superheroes' },
  },
  studentMode: {
    pickProfile: 'Who is going to study?',
    setup: 'Student mode',
    exit: 'Leave student mode',
  },
  unlinked: {
    title: 'This device is no longer linked to the family.',
    body: 'Ask your guardian to sign in with their account to turn student mode on again.',
    action: 'Sign in as guardian',
  },
  studentBlocked: {
    title: 'Ask your guardian to check Frankie TutorIA',
    body: 'Your guardian needs to approve something before you can keep going with your lessons.',
    action: 'Switch profile',
  },
  studentPicker: {
    guardianMode: 'Guardian mode',
    chooseHint: 'Opens the keypad to type your PIN',
    empty: 'There are no students in this family yet. Ask your guardian to add one.',
    errors: {
      offline: 'It looks like there is no internet. Try again.',
      unknown: 'Something went wrong. Try again.',
    },
  },
  pinPad: {
    title: 'Hi, {{name}}',
    instruction: 'Type your PIN and tap Enter.',
    listen: 'Listen',
    back: 'Change profile',
    delete: 'Delete',
    enter: 'Enter',
    entered_one: '{{count}} digit typed',
    entered_other: '{{count}} digits typed',
    errors: {
      incorrect: 'That is not your PIN. Try again.',
      locked_one: 'Wait {{count}} minute and try again.',
      locked_other: 'Wait {{count}} minutes and try again.',
      studentPinMissing: 'Ask your guardian to set a PIN for you.',
      offline: 'It looks like there is no internet. Try again.',
      unknown: 'Something went wrong. Try again.',
    },
  },
  studentModeSetup: {
    title: 'Student mode on this device',
    body: 'Your children open their lessons here with their own PIN. Going back to guardian mode asks for your guardian PIN.',
    loadError: 'We could not get student mode ready.',
    pin: {
      title: 'Your guardian PIN',
      hint: 'So only you can leave student mode. 4 to 6 digits.',
    },
    deviceName: {
      label: 'Name of this device',
      hint: 'You will see it in Settings, in the list of devices.',
      required: 'Type a name for this device.',
      fallback: {
        ios: 'iPhone or iPad',
        android: 'Android phone',
        web: 'Web browser',
      },
    },
    activate: 'Turn on student mode',
    notNow: 'Not now',
    errors: {
      offline: 'No connection. Check your internet and try again.',
      unknown: 'We could not turn on student mode. Try again.',
      pinMissing: 'First create your guardian PIN.',
    },
  },
  // Guardian exit from student mode (M01-R13). DRAFT: copy pending review by Jose (product owner).
  guardianExit: {
    back: 'Back',
    title: 'Guardian PIN',
    body: 'Enter your guardian PIN to leave student mode.',
    forgot: 'I forgot my PIN',
    errors: {
      incorrect_one: 'Wrong PIN. You have {{count}} attempt left.',
      incorrect_other: 'Wrong PIN. You have {{count}} attempts left.',
      offline: 'No connection. Check your internet and try again.',
      unknown: 'We could not check the PIN. Please try again.',
    },
  },
  guardianReauth: {
    forgot: {
      title: 'Sign in to create a new PIN',
      body: 'For your security, confirm it is you with your account. Then you will create a new guardian PIN.',
    },
    locked: {
      title: 'Too many attempts',
      body: 'A wrong PIN was entered 5 times. For your security, sign in with your account and create a new guardian PIN.',
    },
    session: {
      title: 'Sign in again',
      body: 'Your session ended. Sign in with your account to go back to guardian mode.',
    },
    recentAuth: {
      title: 'Sign in once more',
      body: 'More than 5 minutes have passed since you signed in. For your security, sign in again to create your new PIN.',
    },
  },
  guardianPinReset: {
    title: 'Create a new guardian PIN',
    body: 'You will use it to leave student mode on the family devices. The old PIN stops working.',
    pin: {
      title: 'Your new PIN',
      hint: '4 to 6 digits.',
    },
    save: 'Save PIN',
    errors: {
      offline: 'No connection. Check your internet and try again.',
      unknown: 'We could not save the PIN. Please try again.',
    },
  },
  guardianConsents: {
    title: 'Permissions',
    required: 'To continue with the lessons, please review this permission: {{consent}}.',
  },
  studentModeReturn: {
    title: 'This device has student mode',
    body: 'You are in guardian mode. When you are done, go back to student mode so your children can sign in.',
    action: 'Back to student mode',
  },
  placeholder: {
    body: 'This screen is built in its own task.',
  },
  shell: {
    studentPreview: 'Open student mode (development)',
  },
};

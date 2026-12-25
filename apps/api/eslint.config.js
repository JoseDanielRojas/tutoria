import { tutoriaConfig } from '@tutoria/config/eslint';

export default [
  ...tutoriaConfig,
  {
    // Service role bypasses RLS: only workers, jobs, admin modules and the privileged auth
    // repos (identity lookup before claims exist, service-only pin_attempts, DB-13) may use it
    // (DB-04).
    files: ['src/**/*.ts'],
    ignores: [
      'src/worker.ts',
      'src/jobs/**',
      'src/modules/admin/**',
      'src/modules/auth/privileged/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tutoria/db/service',
              message:
                'Service role is only allowed in workers, admin modules and modules/auth/privileged (CLAUDE.md, DB-04).',
            },
          ],
        },
      ],
    },
  },
];

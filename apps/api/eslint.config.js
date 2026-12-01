import { tutoriaConfig } from '@tutoria/config/eslint';

export default [
  ...tutoriaConfig,
  {
    // Service role bypasses RLS: only workers, jobs and admin modules may use it (DB-04).
    files: ['src/**/*.ts'],
    ignores: ['src/worker.ts', 'src/jobs/**', 'src/modules/admin/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tutoria/db/service',
              message:
                'Service role is only allowed in workers and admin modules (CLAUDE.md, DB-04).',
            },
          ],
        },
      ],
    },
  },
];

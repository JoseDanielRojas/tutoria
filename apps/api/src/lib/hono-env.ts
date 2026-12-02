import type { RequestIdVariables } from 'hono/request-id';
import type { AuthContext } from './auth/context.ts';

/** Hono environment shared by the app and every module router. */
export type AppEnv = {
  Variables: RequestIdVariables & {
    /** Set by `authenticate` [BE-X-02]. */
    auth?: AuthContext;
    /** Key for rate limits and idempotency: auth subject or client IP (ids only). */
    clientKey?: string;
  };
};

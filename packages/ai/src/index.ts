// AI layer (specs/backend.md §13). Apps never call Claude/Voyage directly; everything goes through here.
// TODO(M3/M5): callClaude() with budget check, prompt caching, retries and ai_usage metering [BE-AI-02].
export { MODELS, EMBEDDINGS } from './models.ts';
export type { ModelRole, ModelConfig } from './models.ts';

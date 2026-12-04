// AI layer (specs/backend.md §13). Apps never call Claude/Voyage directly; everything goes
// through here: model routing, budget, retries, prompt caching and ai_usage metering.
export { MODELS, EMBEDDINGS, MODEL_PRICES, FALLBACK_BETA } from './models.ts';
export type { ModelRole, ModelConfig, Effort, ModelPrice } from './models.ts';
export { FEATURE_ROLE, DEFAULT_BUDGET_POLICY } from './features.ts';
export type { AiFeature, BudgetPolicy } from './features.ts';
export { AiError, isAiError } from './errors.ts';
export type { AiErrorCode, AiErrorKind } from './errors.ts';
export { silentLogger } from './logger.ts';
export type { AiLogger, AiLogFields, AiLogEvent } from './logger.ts';
export { claudeCostUsd, embeddingCostUsd, addUsage, ZERO_USAGE } from './pricing.ts';
export type { TokenUsage } from './pricing.ts';
export { budgetLevel, BUDGET_WARNING_RATIO, InMemoryUsageRepository } from './usage.ts';
export type { AiUsageRecord, AiUsageRepository, FamilyBudgetState, BudgetLevel } from './usage.ts';
export { TransportError, DEFAULT_RETRY_POLICY } from './retry.ts';
export type { RetryPolicy, Sleep } from './retry.ts';
export { createSdkTransport } from './claude/transport.ts';
export type {
  ClaudeTransport,
  ClaudeRequest,
  ClaudeMessage,
  ClaudeMessageParam,
  ClaudeTool,
  TransportOptions,
} from './claude/transport.ts';
export { createAiClient, buildClaudeRequest } from './claude/client.ts';
export type {
  AiClient,
  AiClientDeps,
  ClaudeCall,
  ClaudeResult,
  ClaudeFeature,
} from './claude/client.ts';
export { createEmbedder, createVoyageTransport } from './voyage/client.ts';
export type { Embedder, EmbedCall, EmbeddingsTransport } from './voyage/client.ts';
export { loadPrompt, tutorSystemPrompt, PROMPT_NAMES } from './prompts.ts';
export type { PromptName, SchoolLevel } from './prompts.ts';
export {
  TUTOR_TOOLS,
  TUTOR_TOOL_SCHEMAS,
  parseTutorToolCall,
  parseTutorToolCalls,
  splitQuestion,
  QuestionType,
  SafetyCategory,
  SafetySeverity,
  AnswerKey,
  AskQuestionInput,
  ShowWhiteboardInput,
  NotifyGuardianInput,
  FlagSafetyInput,
} from './tools/tutor-tools.ts';
export type {
  TutorToolCall,
  TutorToolName,
  PublicQuestionBody,
  ToolParseResult,
} from './tools/tutor-tools.ts';
export { interestLabels, promptSafeInterestOther } from './interests.ts';
export {
  runTutorTurn,
  renderDirective,
  renderStudentContext,
  TutorDirective,
} from './tasks/tutor.ts';
export type {
  TutorTurnInput,
  TutorTurnResult,
  StudentContext,
  MaterialExcerpt,
} from './tasks/tutor.ts';
export {
  extractPage,
  classifySubject,
  tagChunkObjectives,
  gradeOpenAnswer,
  screenStudentMessage,
  requiresSafetyProtocol,
  summarizeSession,
  ExtractionResult,
  SubjectClassification,
  GradeResult,
  SafetyScreen,
  MIN_LEGIBILITY,
  MIN_SUBJECT_CONFIDENCE,
  MAX_SUMMARY_WORDS,
} from './tasks/structured.ts';
export type { PageSource, CurriculumTemplate, StudentAnswer } from './tasks/structured.ts';
export {
  generateAssessmentQuestions,
  questionKeyProblems,
  GeneratedQuestion,
  GeneratedQuestions,
} from './tasks/questions.ts';
export type {
  QuestionGenerationInput,
  QuestionSlotRequest,
  ValidQuestion,
} from './tasks/questions.ts';

import type { GroqToolDefinition } from '../ai/groq-client.js';

export type AssistantActorRole =
  | 'GUEST'
  | 'BUYER'
  | 'FARMER'
  | 'DELIVERY_WORKER'
  | 'ADMIN'
  | 'SUPERADMIN';

export interface ToolActorContext {
  userId: string | null;
  role: AssistantActorRole;
  language: 'en' | 'am' | 'om';
}

export interface ToolExecutionOutput {
  ok: boolean;
  toolName: string;
  retrievedAt: string;
  data?: Record<string, unknown>;
  errorCode?: string;
  message?: string;
}

export interface RegisteredTool {
  name: string;
  allowedRoles: readonly AssistantActorRole[];
  definition: GroqToolDefinition;
  execute: (args: Record<string, unknown>, actor: ToolActorContext) => Promise<Record<string, unknown>>;
}

export function asOptionalString(value: unknown, maxLen = 120): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function asBoundedInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function asBoundedFloat(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

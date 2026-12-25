import type { GroqToolDefinition } from '../ai/groq-client.js';
export type AssistantActorRole = 'GUEST' | 'BUYER' | 'FARMER' | 'DELIVERY_WORKER' | 'ADMIN' | 'SUPERADMIN';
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
export declare function asOptionalString(value: unknown, maxLen?: number): string | undefined;
export declare function asBoundedInt(value: unknown, fallback: number, min: number, max: number): number;
export declare function asBoundedFloat(value: unknown, fallback: number, min: number, max: number): number;
//# sourceMappingURL=types.d.ts.map
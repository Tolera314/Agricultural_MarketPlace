import type { GroqToolDefinition } from '../ai/groq-client.js';
import type { ToolActorContext, ToolExecutionOutput } from './types.js';
/**
 * Returns ONLY the tool definitions permitted for the verified server-side role.
 */
export declare function getAllowedToolDefinitions(actor: ToolActorContext): GroqToolDefinition[];
/**
 * Strictly executes a single read-only tool call after verifying allowlist + RBAC + JSON schema.
 */
export declare function executeAuthorizedTool(toolName: string, rawArgsJson: string, actor: ToolActorContext): Promise<ToolExecutionOutput>;
//# sourceMappingURL=tool-registry.d.ts.map
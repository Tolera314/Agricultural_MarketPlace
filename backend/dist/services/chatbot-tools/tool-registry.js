import { ForbiddenError } from '../../utils/errors.js';
import { adminTools } from './admin-tools.js';
import { deliveryTools } from './delivery-tools.js';
import { farmerTools } from './farmer-tools.js';
import { orderTools } from './order-tools.js';
import { productTools } from './product-tools.js';
const ALL_REGISTERED_TOOLS = [
    ...productTools,
    ...orderTools,
    ...farmerTools,
    ...deliveryTools,
    ...adminTools,
];
const TOOL_MAP = new Map(ALL_REGISTERED_TOOLS.map((t) => [t.name, t]));
/**
 * Returns ONLY the tool definitions permitted for the verified server-side role.
 */
export function getAllowedToolDefinitions(actor) {
    return ALL_REGISTERED_TOOLS
        .filter((t) => t.allowedRoles.includes(actor.role))
        .map((t) => t.definition);
}
/**
 * Strictly executes a single read-only tool call after verifying allowlist + RBAC + JSON schema.
 */
export async function executeAuthorizedTool(toolName, rawArgsJson, actor) {
    const retrievedAt = new Date().toISOString();
    const tool = TOOL_MAP.get(toolName);
    if (!tool) {
        return {
            ok: false,
            toolName,
            retrievedAt,
            errorCode: 'TOOL_NOT_ALLOWLISTED',
            message: `Requested function "${toolName}" is not an approved AgriMarket operation.`,
        };
    }
    if (!tool.allowedRoles.includes(actor.role)) {
        return {
            ok: false,
            toolName,
            retrievedAt,
            errorCode: 'FORBIDDEN_ROLE',
            message: `Access denied. Account role "${actor.role}" is not authorized to invoke "${toolName}".`,
        };
    }
    let parsedArgs = {};
    if (rawArgsJson && rawArgsJson.trim()) {
        try {
            const candidate = JSON.parse(rawArgsJson);
            if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                parsedArgs = candidate;
            }
        }
        catch {
            return {
                ok: false,
                toolName,
                retrievedAt,
                errorCode: 'INVALID_TOOL_ARGUMENTS',
                message: 'Could not parse structured function arguments.',
            };
        }
    }
    try {
        const data = await tool.execute(parsedArgs, actor);
        return {
            ok: true,
            toolName,
            retrievedAt,
            data,
        };
    }
    catch (err) {
        if (err instanceof ForbiddenError) {
            return {
                ok: false,
                toolName,
                retrievedAt,
                errorCode: err.code || 'FORBIDDEN',
                message: err.message,
            };
        }
        console.error(`[ChatbotTool:${toolName}] execution failed for role=${actor.role}:`, err);
        return {
            ok: false,
            toolName,
            retrievedAt,
            errorCode: 'TOOL_EXECUTION_FAILED',
            message: 'Live marketplace data lookup could not be completed cleanly right now.',
        };
    }
}
//# sourceMappingURL=tool-registry.js.map
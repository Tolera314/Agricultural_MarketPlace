export type SupportedAiLanguage = 'en' | 'am' | 'om';
export type AssistantIntent = 'GREETING' | 'DOCUMENTATION' | 'LIVE_DATA' | 'HYBRID' | 'OUT_OF_SCOPE';
export interface IntentClassificationResult {
    intent: AssistantIntent;
    language: SupportedAiLanguage;
    languageConfidence: 'explicit' | 'detected' | 'profile_default';
    suspiciousPromptInjection: boolean;
    requiresLiveData: boolean;
    requiresDocumentation: boolean;
}
export declare function detectMessageLanguage(message: string, profileLanguage?: string | null, explicitPreference?: string | null): {
    language: SupportedAiLanguage;
    confidence: 'explicit' | 'detected' | 'profile_default';
};
export declare function classifyIntent(params: {
    message: string;
    profileLanguage?: string | null | undefined;
    explicitLanguage?: string | null | undefined;
    hasConversationContext?: boolean | undefined;
}): IntentClassificationResult;
//# sourceMappingURL=intent-classifier.d.ts.map
export type KnowledgeValidationErrorCode = 'EXCLUDED_TECHNICAL_DOC' | 'INTERNAL_SECRET_OR_API_LEAK' | 'UNAPPROVED_DOCUMENT' | 'INVALID_CONTENT' | 'UNSUPPORTED_LANGUAGE';
export type DocumentValidationResult = {
    ok: true;
} | {
    ok: false;
    code: KnowledgeValidationErrorCode;
    reason: string;
};
/**
 * Security & quality validation gate executed before any knowledge document is chunked or embedded.
 * Ensures internal technical specs (adr/, figures/, SRS/SDD, developer API docs), secrets,
 * or raw HTTP endpoint documentation cannot enter the user-facing RAG vector store.
 */
export declare function validateKnowledgeDocument(params: {
    sourcePath: string;
    title: string;
    language: string;
    rawContent: string;
    isApproved?: boolean | undefined;
}): DocumentValidationResult;
//# sourceMappingURL=document-validator.d.ts.map
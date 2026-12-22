export type Severity = "error" | "warning" | "info";
export type Kind = "skill" | "instructions" | "cursor-rule";
export interface Problem {
    rule: string;
    severity: Severity;
    line: number;
    message: string;
    fixable?: boolean;
}
export interface RuleInfo {
    severity: Severity;
    about: string;
}
export declare const RULES: Record<string, RuleInfo>;
export declare function estimateTokens(text: string): number;
export declare function kindOf(path: string): Kind | null;
export declare function lintText(source: string, path: string, kind?: Kind): Problem[];
/** Removes invisible characters and trailing spaces. Everything else needs a human. */
export declare function fixText(source: string): string;

import { type Kind, type Problem } from "./rules.js";
export { estimateTokens, fixText, kindOf, lintText, RULES, type Kind, type Problem, type Severity } from "./rules.js";
export { parseFrontmatter } from "./frontmatter.js";
export interface FileResult {
    path: string;
    kind: Kind;
    problems: Problem[];
}
/** All skill and instruction files below a folder, or the file itself. */
export declare function findFiles(target: string): string[];
export declare function lintFile(path: string): FileResult;

export type Value = string | string[] | Record<string, string>;
export interface Field {
    value: Value;
    line: number;
}
export interface Frontmatter {
    found: boolean;
    fields: Map<string, Field>;
    bodyLine: number;
    problems: {
        line: number;
        message: string;
    }[];
}
export declare function parseFrontmatter(lines: string[]): Frontmatter;

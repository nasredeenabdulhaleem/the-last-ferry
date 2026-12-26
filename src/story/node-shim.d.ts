/**
 * The few Node names the test helpers use (testkit.ts files run under Vitest,
 * never in the browser). The project does not depend on @types/node.
 */
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function existsSync(path: string): boolean;
}
declare module 'node:path' {
  export function resolve(...parts: string[]): string;
}
declare const process: { cwd(): string; exit(code?: number): never };
declare function setImmediate(fn: () => void): unknown;

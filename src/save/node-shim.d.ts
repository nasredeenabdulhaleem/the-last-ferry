/**
 * The Node names the save test helpers use beyond those in
 * src/story/node-shim.d.ts (storyTableGen.ts and the tests run under Vitest,
 * never in the browser). The project does not depend on @types/node.
 */
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function writeFileSync(path: string, text: string): void;
}

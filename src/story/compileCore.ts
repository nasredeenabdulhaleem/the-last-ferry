/**
 * Compiling ink with inkjs, given some way to read a file by name. Shared by
 * the dev-server compiler (files come from Vite) and the tests (files come
 * from disk). The build script build/compile-ink.mjs does the same in plain
 * Node. This module pulls in the whole ink compiler: never import it from
 * code that ships.
 */
import { Compiler, CompilerOptions } from 'inkjs/full';

export interface CompileResult {
  json: string | null;
  issues: string[];
}

export function compileInk(mainName: string, read: (name: string) => string): CompileResult {
  const issues: string[] = [];
  const handler = {
    ResolveInkFilename: (name: string): string => name.replace(/^\.\//, ''),
    LoadInkFileContents: (name: string): string => read(name),
  };
  let json: string | null = null;
  try {
    const options = new CompilerOptions(mainName, [], false, (message: string) => issues.push(message), handler);
    const story = new Compiler(read(mainName), options).Compile();
    const out = story ? story.ToJson() : null;
    json = typeof out === 'string' ? out : null;
  } catch (e) {
    issues.push(e instanceof Error ? e.message : String(e));
  }
  return { json, issues };
}

/** The `TITLE: x # card:night` of a night's source, or ''. */
export function titleOf(source: string): string {
  const m = /^\s*TITLE:\s*(.+?)\s*#\s*card:night/m.exec(source);
  return m ? (m[1] as string).trim() : '';
}

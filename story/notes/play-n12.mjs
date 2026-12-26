// Prints one play-through of night12 or epilogue as a transcript (a writer's helper).
//   node story/notes/play-n12.mjs night12 '<json of globals to set>' '<picks>'
// picks: comma-separated; a number is a choice index, text matches a choice label,
// N looks again at the banknote before the next pick. Missing picks take choice 0.
import * as ink from 'inkjs/full';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [,, name, seedJson, script] = process.argv;
const src = fs.readFileSync(path.join(storyDir, name + '.ink'), 'utf8');
const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8') };
const story = new ink.Compiler(src, new ink.CompilerOptions(name+'.ink', [], true, (m)=>console.error(m), fh)).Compile();
for (const [k,v] of Object.entries(JSON.parse(seedJson||'{}'))) story.variablesState[k]=v;
const picks = (script||'').split(',').filter(Boolean); let pi=0;
for(;;){
  while(story.canContinue){ const t=story.Continue().trim(); if(t) console.log(t); }
  const cs=story.currentChoices; if(!cs.length) break;
  let p = picks[pi++] ?? '0';
  if (p==='N'){ story.SwitchFlow('l'); story.ChoosePathString('examine_banknote'); while(story.canContinue){const t=story.Continue().trim(); if(t) console.log('   [ledger] '+t);} story.RemoveFlow('l'); p = picks[pi++] ?? '0'; }
  let i = /^\d+$/.test(p) ? +p : cs.findIndex(c=>c.text.includes(p)); if(i<0||i>=cs.length) i=0;
  console.log('      > '+cs[i].text+'   {'+cs.map(c=>c.text).join(' | ')+'}');
  story.ChooseChoiceIndex(i);
}
console.log('ending', story.variablesState.ending, 'epilogue_open', story.EvaluateFunction('epilogue_open'));

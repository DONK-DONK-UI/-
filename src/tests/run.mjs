// Default to the existing pipeline suite when there are no separate Node suites.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = readdirSync(new URL('.', import.meta.url)).filter(f=>f.endsWith('.test.mjs'));
const [exe,...args] = files.length
  ? [process.execPath,'--test',...files.map(f=>'tests/'+f)]
  : [process.env.SUNSHINE_PYTHON || (process.platform==='win32'?'python':'python3'),
     '-m','unittest','discover','-s','pipeline/tests','-p','test_*.py'];
const result = spawnSync(exe,args,{stdio:'inherit'});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;

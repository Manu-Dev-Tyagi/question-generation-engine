import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('./paper-review.js', import.meta.url))],
  bundle: true, minify: true, format: 'iife', platform: 'browser', write: false,
});
const script = outputFiles[0].text;
if (script.toLowerCase().includes('</script')) throw new Error('Script cannot be safely embedded in HTML.');
const shell = await readFile(new URL('./paper-review-shell.html', import.meta.url), 'utf8');
await writeFile(new URL('./paper-review.html', import.meta.url), shell.replace('/*APP_SCRIPT*/', () => script));

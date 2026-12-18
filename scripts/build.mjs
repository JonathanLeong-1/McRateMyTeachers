import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const project = new URL('../', import.meta.url);
const output = new URL('dist/', project);
const settings = JSON.parse(await readFile(new URL('site-mode.json', project), 'utf8'));
const mode = process.argv.includes('--emulator') ? 'emulator' : settings.mode;
if (!['demo', 'pilot'].includes(settings.mode)) throw new Error('Set mode to "demo" or "pilot" in site-mode.json.');

await rm(output, { recursive: true, force: true });
await mkdir(output);
await Promise.all(['styles.css', 'app.js', 'model.js', 'course-catalogue.js'].map(file => copyFile(new URL(file, project), new URL(file, output))));
const verificationFile = 'google0fa7cb9e7345bd32.html';
await copyFile(new URL(`public/${verificationFile}`, project), new URL(verificationFile, output));
const html = await readFile(new URL('index.html', project), 'utf8');
await writeFile(new URL('index.html', output), html.replace('<html lang="en">', `<html lang="en" data-mode="${mode}">`));
if (mode !== 'demo') {
  await build({
    entryPoints: [fileURLToPath(new URL('pilot.js', project))],
    outfile: fileURLToPath(new URL('pilot.js', output)),
    bundle: true, format: 'esm', platform: 'browser', minify: true,
  });
}

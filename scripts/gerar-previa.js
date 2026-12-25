// Gera previa/previa-prestacao-de-contas.html: a interface inteira em um arquivo, com dados fictícios em memória.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('..', import.meta.url)), p = raiz + '.previa/';
execFileSync(process.execPath, [raiz + 'node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { cwd: raiz, env: { ...process.env, PREVIA: '1' }, stdio: 'inherit' });
const arq = readdirSync(p + 'assets'), js = arq.filter(a => a.endsWith('.js')), css = arq.filter(a => a.endsWith('.css'));
if (js.length !== 1 || css.length !== 1) throw new Error('A prévia deveria ter um só JS e um só CSS: ' + arq.join(', '));
let html = readFileSync(p + 'index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${readFileSync(p + 'assets/' + css[0], 'utf8')}</style>`);
html = html.replace('</body>', () => `<script type="module">${readFileSync(p + 'assets/' + js[0], 'utf8').replace(/<\/script/gi, '<\\/script')}</script></body>`);
mkdirSync(raiz + 'previa', { recursive: true }); writeFileSync(raiz + 'previa/previa-prestacao-de-contas.html', html); rmSync(p, { recursive: true });
console.log(`previa/previa-prestacao-de-contas.html, ${(html.length / 1e6).toFixed(1)} MB`);

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.join(frontendDir, 'dist');
const outFile = path.resolve(frontendDir, '..', 'backend', 'Index.html');

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

// Remove relative favicon & unused GSI script
html = html.replace(/<link[^>]+rel="icon"[^>]*>\s*/gi, '');
html = html.replace(/<script[^>]+accounts\.google\.com\/gsi\/client[^>]*><\/script>\s*/gi, '');

// Inline stylesheet(s)
html = html.replace(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/gi, (_match, href) => {
  const relPath = href.replace(/^\//, '');
  const css = fs.readFileSync(path.join(distDir, relPath), 'utf8');
  return `<style>\n${css}\n</style>`;
});

// Extract & inline module script(s) at end of body
const scripts = [];
html = html.replace(/<script[^>]+type="module"[^>]+src="([^"]+)"[^>]*><\/script>\s*/gi, (_match, src) => {
  const relPath = src.replace(/^\//, '');
  const js = fs.readFileSync(path.join(distDir, relPath), 'utf8').replace(/<\/script/gi, '<\\/script');
  scripts.push(`<script type="module">\n${js}\n</script>`);
  return '';
});

html = html.replace(/<\/body>/i, () => `${scripts.join('\n')}\n  </body>`);

fs.writeFileSync(outFile, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Generated ${outFile} (${kb} KB)`);

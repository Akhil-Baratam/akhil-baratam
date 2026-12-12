import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';

// Inline the small shared stylesheet into each page so first paint needs no extra request.
function inlineCss(): Plugin {
  return {
    name: 'inline-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const pages = Object.values(bundle).filter((f) => f.type === 'asset' && f.fileName.endsWith('.html'));
      const used = new Set<string>();
      for (const html of pages) {
        if (html.type !== 'asset') continue;
        let src = String(html.source);
        for (const [name, f] of Object.entries(bundle)) {
          if (f.type !== 'asset' || !name.endsWith('.css')) continue;
          const re = new RegExp(`<link rel="stylesheet"[^>]*href="\\./${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
          if (!re.test(src)) continue;
          // the CSS lives in assets/, fonts in /fonts: fix the relative path once it moves into the HTML
          const css = String(f.source).replace(/\.\.\/fonts\//g, './fonts/');
          src = src.replace(re, () => `<style>${css}</style>`);
          used.add(name);
        }
        html.source = src;
      }
      for (const n of used) delete bundle[n];
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [inlineCss()],
  build: {
    target: 'es2020', modulePreload: { polyfill: false }, chunkSizeWarningLimit: 700,
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), projects: resolve(__dirname, 'projects.html') } },
  },
});

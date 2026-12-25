import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Single-bundle build is required by scripts/build-apps-script.mjs for Google Apps Script HtmlService
    chunkSizeWarningLimit: 2000,
  },
});

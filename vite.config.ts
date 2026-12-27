import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { showcaseChatPlugin } from './server/showcaseChatPlugin';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [react(), showcaseChatPlugin()],
  server: {
    port: 5179,
    host: '127.0.0.1',
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: path.join(root, 'index.html'),
    },
  },
});

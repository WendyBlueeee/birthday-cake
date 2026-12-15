import {photoPlugin} from './scripts/photos.mjs';
import { defineConfig } from 'vite';
export default defineConfig({
    base: './',
    plugins:[photoPlugin()],
    build: { target: 'es2022', chunkSizeWarningLimit: 850 },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' }
});

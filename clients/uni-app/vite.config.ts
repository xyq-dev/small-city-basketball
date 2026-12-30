import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

// Only the local browser preview needs a proxy. Device requests use the fixed API origin.
const proxy = { '/v1/public/': { target: 'https://basketball.playhubs.cn', changeOrigin: true } };
export default defineConfig({ plugins: [uni()], server: { proxy }, preview: { proxy } });

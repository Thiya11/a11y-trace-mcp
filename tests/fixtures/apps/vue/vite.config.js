import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// `--mode development` builds keep Vue's dev info (__vueParentComponent, __file) like `npm run dev`.
export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
  build: { minify: mode === 'production', sourcemap: mode !== 'production' },
}));

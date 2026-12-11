import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works at any GitHub Pages path.
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: 'index.html',
        gallery: 'gallery.html',
      },
    },
  },
});

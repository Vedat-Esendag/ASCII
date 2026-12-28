import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works at any GitHub Pages path.
  base: './',
  // The hand tracker loads its own code as a module.
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: 'index.html',
        gallery: 'gallery.html',
        camera: 'camera.html',
      },
    },
  },
});

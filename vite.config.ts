import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          quotation: path.resolve(import.meta.dirname, 'quotation.html'),
          dashboardPreview: path.resolve(import.meta.dirname, 'dashboard-preview.html'),
          main: path.resolve(import.meta.dirname, 'index.html'),
          b2b: path.resolve(import.meta.dirname, 'b2b.html'),
          customerApp: path.resolve(import.meta.dirname, 'customer-app.html'),
          shopNow: path.resolve(import.meta.dirname, 'shop-now.html'),
          staff: path.resolve(import.meta.dirname, 'staff.html'),
          exportApp: path.resolve(import.meta.dirname, 'export.html'),
          admin: path.resolve(import.meta.dirname, 'admin-app.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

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
          main: path.resolve(import.meta.dirname, 'index.html'),
          b2b: path.resolve(import.meta.dirname, 'b2b.html'),
          customerApp: path.resolve(import.meta.dirname, 'customer-app.html'),
          shopNow: path.resolve(import.meta.dirname, 'shop-now.html'),
          staff: path.resolve(import.meta.dirname, 'staff.html'),
          admin: path.resolve(import.meta.dirname, 'admin-app.html'),
        },
      },
    },
    // Extra customer profile fields (DOB, alt phone, landmark, GSTIN, language,
    // payment pref) plus account deletion stay on unless a build explicitly turns
    // them off. This used to come from .env.production, which is no longer tracked;
    // keeping the default here means CI and local builds behave the same as before.
    define: {
      'import.meta.env.VITE_EXTRA_FIELDS': JSON.stringify(process.env.VITE_EXTRA_FIELDS ?? '1'),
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

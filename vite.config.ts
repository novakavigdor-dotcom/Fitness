import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Writes Netlify's _redirects file at build time:
 *  - /__/auth/* and /__/firebase/* go to Firebase, so Google sign-in runs on
 *    your own domain (needed for iPhone Safari and home-screen apps).
 *  - everything else serves the app.
 */
function netlifyRedirects(projectId: string | undefined): Plugin {
  return {
    name: 'netlify-redirects',
    apply: 'build',
    generateBundle() {
      const lines = projectId
        ? [
            `/__/auth/*      https://${projectId}.firebaseapp.com/__/auth/:splat      200!`,
            `/__/firebase/*  https://${projectId}.firebaseapp.com/__/firebase/:splat  200!`,
          ]
        : [];
      lines.push('/*  /index.html  200');
      this.emitFile({ type: 'asset', fileName: '_redirects', source: lines.join('\n') + '\n' });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    netlifyRedirects(loadEnv(mode, process.cwd(), 'VITE_').VITE_FIREBASE_PROJECT_ID),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Locked In',
        short_name: 'Locked In',
        description: 'Fantasy league for you and your friends. Earn points from food and workouts.',
        theme_color: '#07080a',
        background_color: '#07080a',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Firebase sign-in pages must always come from the network.
        navigateFallbackDenylist: [/^\/__\//],
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 900 },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.function.test.ts'],
    environment: 'node',
  },
}));

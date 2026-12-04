import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE lets the same build work at a domain root ("/") or a subpath like GitHub Pages ("/repo-name/").
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'CW Trainer',
        short_name: 'CW',
        description: 'Koch/Farnsworth Morse code trainer',
        theme_color: '#0f1216',
        background_color: '#0f1216',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});

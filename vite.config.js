import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  plugins: [
    react(),
    basicSsl() // Generates the mandatory secure https:// context for Spotify
  ],
  server: {
    host: true // Keeps the server exposed to your iPad over Wi-Fi
  }
});

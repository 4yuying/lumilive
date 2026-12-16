import { defineConfig } from 'vite'
import roomPlugin from './server/room.mjs'

export default defineConfig(({ mode }) => ({
  plugins: [roomPlugin()],
  // The browser only receives a capability flag. The API key stays on Vercel.
  define: {
    __LUMI_PUBLIC_SETLIST__: JSON.stringify(mode === 'vercel' && !!process.env.YOUTUBE_DATA_API_KEY),
  },
}))

import { defineConfig } from 'vite'
import roomPlugin from './server/room.mjs'

export default defineConfig(({ mode }) => ({
  plugins: [roomPlugin()],
  // Keep the engine cacheable across changes to the venue and song list.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
            { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
          ],
        },
      },
    },
  },
  // The browser only receives a capability flag. The API key stays on Vercel.
  define: {
    __LUMI_PUBLIC_SETLIST__: JSON.stringify(mode === 'vercel' && !!process.env.YOUTUBE_DATA_API_KEY),
  },
}))

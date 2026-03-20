import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api/agent": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: () => "/",
      },
      "/api/healthz": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: () => "/healthz",
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
})

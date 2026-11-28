import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri expects a fixed dev port and no screen clearing.
export default defineConfig({
  plugins: [react()],
  // Test hooks are compiled only into the E2E test build (MDE_E2E=1); installers never contain them.
  define: { __MDE_E2E__: JSON.stringify(process.env.MDE_E2E === "1") },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/test-data/**"] } },
  build: {
    // WebView2 (Windows) and WKWebView (macOS 14+).
    target: ["chrome120", "safari17"],
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
  },
  worker: { format: "es" },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.ts"],
  },
} as any);

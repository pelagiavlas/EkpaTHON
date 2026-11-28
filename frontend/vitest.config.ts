import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Component tests (focus, live regions, errors). Kept apart from vite.config.ts so the PWA plugin stays out.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx"],
    restoreMocks: true,
    setupFiles: ["src/test/setup.ts"],
  },
});

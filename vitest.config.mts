import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { configDefaults, defineConfig } from "vitest/config";

// Per the bundled Next.js 16 Vitest guide. `passWithNoTests` stays unset so a
// broken `include` pattern that finds zero tests fails the run.
export default defineConfig({
  plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] }), react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    exclude: [
      ...configDefaults.exclude,
      ".kiro/**",
      ".claude/**",
      ".agents/**",
      "e2e/**",
    ],
  },
});

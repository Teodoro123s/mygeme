import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.GITHUB_PAGES === "true" ? "/mygeme/" : "/",
  plugins: [react()],
  worker: {
    format: "es",
  },
  test: {
    include: ["tests/**/*.test.js"],
    exclude: ["tests/e2e/**"],
  },
});

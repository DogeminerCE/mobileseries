import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [react()],
  envDir: process.env.ROY_ENV_DIR || ".",
});

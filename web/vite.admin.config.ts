import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The staff site (admin): a separate web app on its own address, built from admin/index.html.
// It shares src/ with the main site. `npm run dev:admin` serves it on :5174;
// `npm run build:admin` writes it to dist-admin/.
export default defineConfig({
  root: "admin",
  publicDir: "../public",
  plugins: [react()],
  build: { outDir: "../dist-admin", emptyOutDir: true },
  server: {
    port: 5174,
    proxy: { "/api": "http://localhost:5050" },
  },
});

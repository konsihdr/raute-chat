import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative Pfade, damit der Build aus jedem Unterordner heraus
  // (file://, Unterverzeichnis eines Webservers, Electron/Tauri) funktioniert.
  base: "./",
});

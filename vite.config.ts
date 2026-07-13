import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const dirname = fileURLToPath(new URL(".", import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(dirname, "package.json"), "utf-8")) as { version: string };

/**
 * Schreibt <outDir>/version.json mit der aktuellen Build-Version. Die App
 * pollt das gegen die einkompilierte __APP_VERSION__ und zeigt einen
 * Update-Hinweis, sobald auf dem Server ein neuerer Build liegt (src/update.ts).
 */
function versionFile(): Plugin {
  let outDir = "dist";
  return {
    name: "write-version-json",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      writeFileSync(
        resolve(dirname, outDir, "version.json"),
        JSON.stringify({ version: pkg.version, builtAt: new Date().toISOString() }),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), versionFile()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  // Relative Pfade, damit der Build aus jedem Unterordner heraus
  // (file://, Unterverzeichnis eines Webservers, Electron/Tauri) funktioniert.
  base: "./",
});

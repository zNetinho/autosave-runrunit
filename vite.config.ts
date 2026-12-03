import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(root, "src/popup/index.html"),
        background: resolve(root, "src/background.ts"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
  plugins: [
    {
      name: "mv3-manifest",
      closeBundle() {
        const dist = resolve(root, "dist");
        mkdirSync(dist, { recursive: true });
        const manifest = JSON.parse(
          readFileSync(resolve(root, "manifest.json"), "utf8"),
        ) as {
          action: { default_popup: string };
          background?: { service_worker: string; type?: string };
          content_scripts: Array<{ js: string[] }>;
        };
        manifest.action.default_popup = "src/popup/index.html";
        manifest.content_scripts[0].js = ["content.js"];
        if (manifest.background) {
          manifest.background.service_worker = "background.js";
        }
        writeFileSync(
          resolve(dist, "manifest.json"),
          `${JSON.stringify(manifest, null, 2)}\n`,
        );
        const icons = resolve(root, "public/icons");
        try {
          cpSync(icons, resolve(dist, "icons"), { recursive: true });
        } catch {
          // icons optional
        }
      },
    },
  ],
});

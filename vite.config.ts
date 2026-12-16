import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  base: "/makeAQuiz-ak/",
  server: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:" + (process.env.API_PORT || 8787) },
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    {
      name: "version-offline-cache",
      apply: "build",
      closeBundle() {
        if (existsSync("dist/sw.js"))
          writeFileSync(
            "dist/sw.js",
            readFileSync("dist/sw.js", "utf8").replace(
              "BUILD_ID",
              createHash("sha256")
                .update(readFileSync("dist/index.html"))
                .digest("hex")
                .slice(0, 14),
            ),
          );
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});

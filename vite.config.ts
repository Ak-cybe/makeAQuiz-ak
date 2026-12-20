import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

function protectPage(file: string, api: string) {
  const html = readFileSync(file, "utf8");
  // Allow the existing GitHub Pages redirect only, including its exact whitespace.
  const redirect = html.match(/<script type="text\/javascript">([\s\S]*?)<\/script>/);
  if (!redirect) throw Error("Missing Pages redirect in " + file);
  const hash = createHash("sha256").update(redirect[1].replace(/\r\n?/g, "\n")).digest("base64");
  const sources = ["'self'", "https://0.peerjs.com", "wss://0.peerjs.com"];
  if (api) {
    const base = "https://example.invalid";
    const url = new URL(api, base);
    if (!/^https?:$/.test(url.protocol) || /[^a-zA-Z0-9.[\]:_-]/.test(url.host) || url.username || url.password)
      throw Error("Invalid classroom API origin");
    if (url.origin !== base) sources.push(url.origin);
  }
  const policy = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'",
    "form-action 'self'", "script-src 'self' 'sha256-" + hash + "'",
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "worker-src 'self' blob:", "connect-src " + sources.join(" "),
  ].join("; ");
  if (!html.includes("<head>")) throw Error("Missing head in " + file);
  writeFileSync(file, html.replace("<head>", `<head>\n  <meta http-equiv="Content-Security-Policy" content="${policy}">`));
}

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
      name: "pages-content-security-policy",
      apply: "build",
      writeBundle(options) {
        const dir = options.dir || "dist";
        for (const page of ["index.html", "404.html"])
          protectPage(path.join(dir, page), this.environment.config.env.VITE_CLASSROOM_API);
      },
    },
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

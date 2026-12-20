import { createServer } from "node:http";
import worker, { MAX_BODY_BYTES } from "./worker.ts";
import { database } from "./sqlite.mjs";
const env = {
  DB: database(process.env.QUIZ_DB || "classroom.sqlite"),
  SITE_ORIGIN: process.env.SITE_ORIGIN || "http://localhost:8080",
};
createServer(async (req, res) => {
  try {
    let raw = "";
    let bytes = 0;
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_BODY_BYTES) {
        res.writeHead(413, { "Content-Type": "application/json", "Cache-Control":"no-store" }).end(JSON.stringify({ error:"Quiz too large." }));
        return;
      }
    }
    const response = await worker.fetch(
      new Request("http://localhost/api", {
        method: req.method,
        // Use the socket address instead of trusting client-supplied proxy headers.
        headers: { ...req.headers, "cf-connecting-ip": req.socket.remoteAddress },
        body: req.method === "POST" ? raw : undefined,
      }),
      env,
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  } catch {
    res.writeHead(500).end();
  }
}).listen(Number(process.env.API_PORT || 8787), "127.0.0.1", () =>
  console.log("Classroom API ready"),
);

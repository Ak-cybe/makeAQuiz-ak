import { createServer } from "node:http";
import worker from "./worker.ts";
import { database } from "./sqlite.mjs";
const env = {
  DB: database(process.env.QUIZ_DB || "classroom.sqlite"),
  SITE_ORIGIN: process.env.SITE_ORIGIN || "http://localhost:8080",
};
createServer(async (req, res) => {
  try {
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 450000) {
        res.writeHead(413).end();
        return;
      }
    }
    const response = await worker.fetch(
      new Request("http://localhost/api", {
        method: req.method,
        headers: req.headers,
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

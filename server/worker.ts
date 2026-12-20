import { z } from "zod";

interface Statement {
  bind(...args: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface Database {
  prepare(sql: string): Statement;
}
type Env = { DB: Database; SITE_ORIGIN: string; RETENTION_DAYS?: string };

// Per process/Worker isolate. A school may share one public address, so
// autosaves and submissions have their own budget, separate from teacher writes.
const minute = 60_000;
const limits = { requests: 9000, sync: 8000, general: 600, teacher: 30 };
type Budget = keyof typeof limits;
export function createLimiter() {
  const clients = new Map<string, Record<Budget, number> & { until: number }>();
  return (address: string, budget: Budget, now = Date.now()) => {
    let client = clients.get(address);
    if (!client || now >= client.until) {
      // Entries are ordered by creation time. Bound memory even under churn.
      for (const [key, value] of clients) {
        if (value.until > now && clients.size < 4096) break;
        clients.delete(key);
      }
      client = { requests: 0, sync: 0, general: 0, teacher: 0, until: now + minute };
      clients.set(address, client);
    }
    return ++client[budget] > limits[budget] ? Math.ceil((client.until - now) / 1000) : 0;
  };
}
const limit = createLimiter();

// No HTTP route. Only operators who set a retention period and a cron trigger
// opt into removing old attempts. Keep pending offline submissions for review.
export async function expireAttempts(env: Env, now = Date.now()) {
  const days = env.RETENTION_DAYS;
  if (!days) return 0;
  if (!/^[1-9]\d{0,3}$/.test(days)) throw Error("Invalid RETENTION_DAYS");
  const result = await env.DB.prepare(
    `DELETE FROM attempts WHERE batch IN
      (SELECT code FROM batches WHERE closed IS NOT NULL AND closed <= ?)
      AND (decision IS NULL OR decision <> 'pending')`,
  ).bind(now - Number(days) * 86_400_000).run();
  return result.meta.changes;
}
type Quiz = { id: string; content: string; practice: string | null };
type Batch = {
  code: string;
  quiz: string;
  label: string;
  start: number;
  deadline: number | null;
  duration: number | null;
  locked: number;
  closed: number | null;
  release: number;
};
type Attempt = {
  id: string;
  batch: string;
  name: string;
  roll: string;
  number: number;
  started: number;
  expires: number | null;
  submitted: number | null;
  retry: number;
  rev: number;
  answers: string;
  late: string | null;
  decision: string | null;
};
type Entries = Record<string, string>;
const text = z.string().trim().min(1);
const option = z.enum(["A", "B", "C", "D"]);
const question = z
  .object({
    id: z.number().int().positive(),
    question: text.max(3000),
    options: z
      .array(z.object({ id: option, text: text.max(1500) }))
      .min(2)
      .max(4),
    correctAnswer: option,
    explanation: z.string().max(5000),
  })
  .refine(
    (q) =>
      new Set(q.options.map((o) => o.id)).size === q.options.length &&
      q.options.some((o) => o.id === q.correctAnswer),
  );
const content = z
  .object({
    name: text.max(120),
    description: z.string().max(1000),
    questions: z.array(question).min(1).max(200),
    timePerQuestion: z.number().int().min(1).max(3600),
  })
  .refine(
    (q) => new Set(q.questions.map((i) => i.id)).size === q.questions.length,
  );
type Paper = z.infer<typeof content>;
const secret = z.string().regex(/^[a-f0-9]{32,64}$/);
const token = () => crypto.randomUUID().replaceAll("-", "");
async function hash(value: string) {
  const data = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(data), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
class Invalid extends Error {}
function check(ok: unknown, message = "Invalid or expired code."): asserts ok {
  if (!ok) throw new Invalid(message);
}
function finished(a: Attempt, b: Batch, now: number) {
  return !!(a.submitted || b.closed || (a.expires && now >= a.expires));
}
function grade(answers: Entries, paper: Paper) {
  return paper.questions.filter((q) => answers[q.id] === q.correctAnswer)
    .length;
}
function studentPaper(p: Paper) {
  return {
    name: p.name,
    questions: p.questions.map(({ question, id, options }) => ({
      question,
      id,
      options,
    })),
  };
}
const timestamp = z.number().int().min(0).max(8640000000000000);
const input = z.object({
  action: text,
  token: z.string().max(80).default(""),
  code: z.string().max(80).default(""),
  data: z.unknown(),
});
export async function execute(db: Database, body: unknown, now = Date.now()) {
  const { action, token: key, code, data } = input.parse(body);
  const sql = (query: string, ...values: unknown[]) =>
    db.prepare(query).bind(...values);
  const digest = await hash(key);
  if (action === "publish") {
    const paper = content.parse(data);
    const admin = token(),
      recovery = token(),
      id = token();
    await sql(
      "INSERT INTO quizzes(id,admin,recovery,content) VALUES(?,?,?,?)",
      id,
      await hash(admin),
      await hash(recovery),
      JSON.stringify(paper),
    ).run();
    return { admin, recovery, id, name: paper.name };
  }
  if (action === "recover") {
    const admin = token();
    const row = await sql(
      "UPDATE quizzes SET admin=? WHERE recovery=? RETURNING id,content",
      await hash(admin),
      digest,
    ).first<Quiz>();
    check(row);
    return { admin, id: row.id, name: JSON.parse(row.content).name };
  }
  if (action === "practice") {
    const quiz = await sql(
      "SELECT content FROM quizzes WHERE practice=?",
      code,
    ).first<Quiz>();
    check(quiz);
    return JSON.parse(quiz.content);
  }
  if (["join", "info"].includes(action)) {
    const b = await sql(
      "SELECT * FROM batches WHERE code=?",
      code,
    ).first<Batch>();
    check(b);
    const q = await sql(
      "SELECT content FROM quizzes WHERE id=?",
      b.quiz,
    ).first<Quiz>();
    check(q);
    const paper: Paper = JSON.parse(q.content);
    if (action === "info")
      return { title: paper.name, count: paper.questions.length, ...b };
    const who = z
      .object({
        name: text.max(100),
        roll: text.max(48),
        resume: secret,
        result: secret,
      })
      .parse(data);
    const roll = who.roll.toUpperCase();
    const resume = await hash(who.resume);
    const last = await sql(
      "SELECT * FROM attempts WHERE batch=? AND roll=? ORDER BY number DESC LIMIT 1",
      code,
      roll,
    ).first<Attempt & { resume: string; result: string }>();
    const result = await hash(who.result);
    if (last?.resume === resume && last.result === result)
      return { paper: studentPaper(paper), expires: last.expires, now };
    check(
      !b.locked &&
        !b.closed &&
        b.start <= now &&
        (!b.deadline || now < b.deadline),
      "This batch is not accepting entries.",
    );
    check(
      !last || last.retry,
      "This roll already has an attempt. Resume on the original browser or ask your teacher.",
    );
    const expires = b.deadline || (b.duration ? now + b.duration : null);
    const inserted = await sql(
      `INSERT OR IGNORE INTO attempts(id,batch,name,roll,number,resume,result,started,expires)
    SELECT ?,?,?,?,?,?,?,?,? FROM batches WHERE code=? AND locked=0 AND closed IS NULL`,
      token(),
      code,
      who.name,
      roll,
      (last?.number || 0) + 1,
      resume,
      result,
      now,
      expires,
      code,
    ).run();
    check(inserted.meta.changes, "Attempt already started or batch closed.");
    return { paper: studentPaper(paper), expires, now };
  }
  if (action === "sync" || action === "result") {
    const a = await sql(
      action === "sync"
        ? "SELECT * FROM attempts WHERE resume=?"
        : "SELECT * FROM attempts WHERE result=?",
      digest,
    ).first<Attempt>();
    check(a);
    const b = await sql(
      "SELECT * FROM batches WHERE code=?",
      a.batch,
    ).first<Batch>();
    check(b);
    const q = await sql(
      "SELECT content FROM quizzes WHERE id=?",
      b.quiz,
    ).first<Quiz>();
    check(q);
    const p: Paper = JSON.parse(q.content);
    const done = finished(a, b, now);
    const accepted: Entries = JSON.parse(a.answers);
    if (action === "result") {
      check(done, "Test still in progress.");
      const release = b.release;
      return {
        name: p.name,
        batch: b.label,
        roll: a.roll,
        review: a.decision,
        total: p.questions.length,
        score: release & 1 ? grade(accepted, p) : null,
        questions:
          release & 6
            ? p.questions.map((i) => ({
                question: i.question,
                selected: i.options.find((o) => o.id === accepted[i.id])?.text,
                correct:
                  release & 2
                    ? i.options.find((o) => o.id === i.correctAnswer)?.text
                    : undefined,
                explanation: release & 4 ? i.explanation : undefined,
              }))
            : [],
      };
    }
    const update = z
      .object({
        rev: z.number().int().nonnegative(),
        answers: z.record(z.string(), option),
        submit: z.boolean(),
      })
      .parse(data);
    for (const [id, value] of Object.entries(update.answers))
      check(
        p.questions.some(
          (i) => String(i.id) === id && i.options.some((o) => o.id === value),
        ),
        "Invalid answer",
      );
    const answers = JSON.stringify(update.answers);
    if (done) {
      // A late snapshot is proposed once. It never overwrites accepted answers without review.
      if (
        !a.submitted &&
        !a.decision &&
        update.rev > a.rev &&
        p.questions.some((i) => accepted[i.id] !== update.answers[i.id])
      ) {
        await sql(
          "UPDATE attempts SET late=?,decision='pending' WHERE id=? AND submitted IS NULL AND decision IS NULL AND rev=?",
          answers,
          a.id,
          a.rev,
        ).run();
      }
      return { done: true, now };
    }
    if (update.rev < a.rev || (update.rev === a.rev && answers !== a.answers))
      return { conflict: true, rev: a.rev, answers: accepted, now };
    if (update.rev > a.rev || update.submit) {
      const write = await sql(
        `UPDATE attempts SET answers=?,rev=?,submitted=? WHERE id=? AND rev=? AND submitted IS NULL
      AND EXISTS(SELECT 1 FROM batches WHERE code=? AND closed IS NULL)`,
        answers,
        update.rev,
        update.submit ? now : null,
        a.id,
        a.rev,
        b.code,
      ).run();
      check(write.meta.changes, "State changed. Sync again.");
    }
    return { done: update.submit, now };
  }
  const quiz = await sql(
    "SELECT id,content,practice FROM quizzes WHERE admin=?",
    digest,
  ).first<Quiz>();
  check(quiz, "Check the private admin link or use your recovery key.");
  const paper: Paper = JSON.parse(quiz.content);
  const batches = (
    await sql(
      "SELECT * FROM batches WHERE quiz=? ORDER BY start",
      quiz.id,
    ).all<Batch>()
  ).results;
  if (action === "dashboard") {
    const rows = (
      await sql(
        "SELECT a.id,a.batch,a.name,a.roll,a.number,a.started,a.expires,a.submitted,a.retry,a.answers,a.late,a.decision FROM attempts a JOIN batches b ON a.batch=b.code WHERE b.quiz=? ORDER BY a.started DESC",
        quiz.id,
      ).all<Attempt>()
    ).results;
    return {
      id: quiz.id,
      paper,
      batches,
      practice: quiz.practice,
      rows: rows.map((a) => {
        const b = batches.find((i) => i.code === a.batch)!;
        const answers = JSON.parse(a.answers);
        return {
          ...a,
          answers,
          late: a.late ? JSON.parse(a.late) : null,
          done: finished(a, b, now),
          score: grade(answers, paper),
        };
      }),
    };
  }
  if (action === "batch") {
    const b = z
      .object({
        label: text.max(80),
        start: timestamp,
        deadline: timestamp.nullable(),
        duration: z.number().int().min(60000).max(86400000).nullable(),
      })
      .parse(data);
    check(
      b.deadline === null || (!b.duration && b.deadline > Math.max(now, b.start)),
      "Choose a future deadline after the start.",
    );
    const join = token().slice(0, 10);
    await sql(
      "INSERT INTO batches(code,quiz,label,start,deadline,duration) VALUES(?,?,?,?,?,?)",
      join,
      quiz.id,
      b.label,
      b.start,
      b.deadline,
      b.duration,
    ).run();
    return { code: join };
  }
  if (action === "share") {
    const practice = z.boolean().parse(data) ? token() : null;
    await sql(
      "UPDATE quizzes SET practice=? WHERE id=?",
      practice,
      quiz.id,
    ).run();
    return { practice };
  }
  const batch = batches.find((b) => b.code === code);
  check(batch);
  if (action === "release")
    await sql(
      "UPDATE batches SET release=? WHERE code=?",
      z.number().int().min(0).max(7).parse(data),
      code,
    ).run();
  else if (action === "lock")
    await sql(
      "UPDATE batches SET locked=? WHERE code=?",
      Number(z.boolean().parse(data)),
      code,
    ).run();
  else if (action === "end")
    await sql(
      "UPDATE batches SET closed=COALESCE(closed,?),locked=1 WHERE code=?",
      now,
      code,
    ).run();
  else if (["accept", "reject", "retry"].includes(action)) {
    const a = await sql(
      "SELECT * FROM attempts WHERE id=? AND batch=?",
      secret.parse(data),
      code,
    ).first<Attempt>();
    check(
      a && finished(a, batch, now),
      "Only finished attempts can be reviewed.",
    );
    if (action === "retry")
      await sql("UPDATE attempts SET retry=1 WHERE id=?", a.id).run();
    else {
      check(a.decision === "pending", "Already reviewed.");
      const reviewed = await sql(
        "UPDATE attempts SET answers=?,decision=? WHERE id=? AND decision='pending'",
        action === "accept" ? a.late : a.answers,
        action === "accept" ? "approved" : "rejected",
        a.id,
      ).run();
      check(reviewed.meta.changes, "Already reviewed.");
    }
  } else throw new Invalid("Unknown action");
  return { ok: true };
}
export const MAX_BODY_BYTES = 450000;
async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let raw = "";
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) return raw + decoder.decode();
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(part.value, {stream: true});
    }
  } finally {
    reader.releaseLock();
  }
}
export default {
  async scheduled(_event: unknown, env: Env) {
    await expireAttempts(env);
  },
  async fetch(request: Request, env: Env) {
    const headers = {
      "Access-Control-Allow-Origin": env.SITE_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers });
    try {
      if (request.method !== "POST")
        return Response.json({error: "POST required."}, {status: 405, headers});
      const address = request.headers.get("CF-Connecting-IP") || "local";
      const throttled = (seconds: number) => Response.json(
        { error: "Too many requests. Retry shortly." },
        { status: 429, headers: { ...headers, "Retry-After": String(seconds) } },
      );
      const wait = limit(address, "requests");
      if (wait) return throttled(wait);
      const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
      if (type !== "application/json")
        return Response.json({error: "Expected JSON"}, {status: 415, headers});
      const raw = await readBody(request);
      if (raw === null)
        return Response.json({error: "Quiz too large."}, {status: 413, headers});
      const body = JSON.parse(raw);
      const action = typeof body?.action === "string" ? body.action.trim() : "";
      const budget = action === "sync" ? "sync"
        : action === "publish" || action === "recover" ? "teacher" : "general";
      const delay = limit(address, budget);
      if (delay) return throttled(delay);
      return Response.json(await execute(env.DB, body), { headers });
    } catch (e) {
      const message =
        e instanceof Invalid
          ? e.message
          : e instanceof z.ZodError || e instanceof SyntaxError
            ? "Check input format, size and answer keys."
            : "Service unavailable. Retry shortly.";
      return Response.json(
        { error: message },
        {
          status: e instanceof Invalid || e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 503,
          headers,
        },
      );
    }
  },
};

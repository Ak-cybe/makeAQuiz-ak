import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { createLimiter, execute, expireAttempts } from "../server/worker.ts";
import { database } from "../server/sqlite.mjs";
const random = () => crypto.randomUUID().replaceAll("-", "");
const student = (roll = "001") => ({
  name: "Demo",
  roll,
  resume: random(),
  result: random(),
});
const paper = {
  name: "Class quiz",
  description: "Test",
  timePerQuestion: 30,
  questions: Array.from({ length: 30 }, (_, i) => ({
    id: i + 1,
    question: "Example " + (i + 1),
    options: [
      { id: "A", text: "Yes" },
      { id: "B", text: "No" },
    ],
    correctAnswer: "B",
    explanation: "Test reason",
  })),
};
async function setup(t) {
  const db = database();
  t.after(() => db.close());
  let now = 100000;
  const call = (action, token = "", code = "", data) =>
    execute(db, { action, token, code, data }, now);
  const { admin, recovery } = await call("publish", "", "", paper);
  const manage = (action, code, data) => call(action, admin, code, data);
  const create = async (extra = {}) =>
    (
      await manage("batch", "", {
        label: "Morning",
        start: 0,
        duration: null,
        deadline: null,
        ...extra,
      })
    ).code;
  const join = (code, s) => call("join", "", code, s);
  const sync = (s, rev, answers, submit = false) =>
    call("sync", s.resume, "", { rev, answers, submit });
  return {
    db,
    call,
    manage,
    create,
    join,
    sync,
    admin,
    recovery,
    advance: (n) => {
      now += n;
    },
  };
}
test("rate budgets isolate shared-school sync, reset and separate addresses", () => {
  const limit = createLimiter();
  for (let i = 0; i < 30; i++) assert.equal(limit("school", "teacher", 0), 0);
  assert.equal(limit("school", "teacher", 1000), 59);
  assert.equal(limit("other", "teacher", 1000), 0);
  for (let i = 0; i < 50 * 61; i++) assert.equal(limit("school", "sync", 2000), 0);
  assert.equal(limit("school", "teacher", 60000), 0);
});

test("API returns a retry time without blocking students or preflight", async t => {
  const DB = database();
  t.after(() => DB.close());
  const env = { DB, SITE_ORIGIN: "https://example.test" };
  const send = (action, method = "POST") => worker.fetch(new Request("https://example.test/api", {
    method, headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
    body: method === "POST" ? JSON.stringify({ action }) : undefined,
  }), env);
  for (let i = 0; i < 30; i++) assert.equal((await send(" publish ")).status, 400);
  const response = await send("recover");
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) > 0);
  assert.equal(response.headers.get("access-control-allow-origin"), env.SITE_ORIGIN);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await send("join")).status, 400);
  assert.equal((await send("", "OPTIONS")).status, 200);
});

test("opt-in retention preserves open, recently closed and pending attempts", async t => {
  const { db, manage, create, join, sync, advance } = await setup(t);
  const env = { DB: db, SITE_ORIGIN: "https://example.test" };
  const old = await create();
  const open = await create();
  const recent = await create();
  const pending = student("002");
  for (const code of [old, open, recent]) await join(code, student());
  await join(old, pending);
  await manage("end", old);
  await sync(pending, 1, { 1: "A" });
  const age = 31 * 86400000;
  advance(age);
  await manage("end", recent);
  const now = 100000 + age;
  assert.equal(await expireAttempts(env, now), 0);
  await assert.rejects(expireAttempts({ ...env, RETENTION_DAYS: "0" }, now));
  const enabled = { ...env, RETENTION_DAYS: "30" };
  assert.equal(await expireAttempts(enabled, now), 1);
  const { rows, batches } = await manage("dashboard");
  assert.equal(batches.length, 3);
  assert.equal(rows.length, 3);
  assert.equal(rows.find(r => r.batch === old).decision, "pending");
  assert.equal(await expireAttempts(enabled, now), 0);
});

test("access scopes, batch isolation, release controls and reattempt", async (t) => {
  const { call, manage, create, join, sync, recovery, admin } = await setup(t);
  const a = await create(),
    b = await create();
  const s = student();
  const attempt = await join(a, s);
  assert.ok(!JSON.stringify(attempt).includes("correctAnswer"));
  await assert.rejects(join(a, student()));
  await join(b, student());
  await assert.rejects(call("dashboard", s.result));
  await sync(s, 1, { 1: "B", 2: "A" }, true);
  await sync(s, 2, { 1: "A" }, true);
  assert.equal((await call("result", s.result)).score, null);
  await manage("release", a, 1);
  const result = await call("result", s.result);
  assert.equal(result.score, 1);
  assert.equal(result.questions.length, 0);
  await manage("release", a, 2);
  const answers = await call("result", s.result);
  assert.equal(answers.questions[0].correct, "No");
  assert.equal(answers.questions[0].explanation, undefined);
  const row = (await manage("dashboard")).rows.find((r) => r.batch === a);
  await manage("retry", a, row.id);
  await join(a, student());
  await assert.rejects(join(a, student()));
  const { practice } = await manage("share", "", true);
  assert.equal((await call("practice", "", practice)).questions.length, 30);
  await manage("share", "", false);
  await assert.rejects(call("practice", "", practice));
  const next = await call("recover", recovery);
  assert.notEqual(next.admin, admin);
  await assert.rejects(manage("dashboard"));
  assert.equal((await call("dashboard", next.admin)).rows.length, 3);
});
test("deadline, stale revisions and late submissions preserve original answers", async (t) => {
  const { call, manage, create, join, sync, advance } = await setup(t);
  const a = await create({ deadline: 160000 }),
    b = await create({ duration: 60000 });
  advance(20000);
  const s = student();
  assert.equal((await join(a, s)).expires, 160000);
  assert.equal((await join(b, student())).expires, 180000);
  const first = Object.fromEntries(
    paper.questions.slice(0, 25).map((q) => [q.id, "B"]),
  );
  await sync(s, 25, first);
  assert.ok((await sync(s, 2, {})).conflict);
  advance(41000);
  const all = Object.fromEntries(paper.questions.map((q) => [q.id, "B"]));
  await sync(s, 30, all, true);
  const row = (await manage("dashboard")).rows.find((r) => r.batch === a);
  assert.equal(row.score, 25);
  assert.equal(row.decision, "pending");
  await manage("accept", a, row.id);
  await manage("release", a, 1);
  assert.equal((await call("result", s.result)).score, 30);
  await assert.rejects(join(a, student("new")));
});
test("no timer allows stopping entries before closing all, with rejected late changes", async (t) => {
  const { manage, create, join, sync } = await setup(t);
  const a = await create(),
    s = student();
  await join(a, s);
  await manage("lock", a, true);
  await assert.rejects(join(a, student("002")));
  assert.equal((await sync(s, 1, { 1: "B" })).done, false);
  await manage("end", a);
  assert.equal((await sync(s, 2, { 2: "B" })).done, true);
  const [row] = (await manage("dashboard")).rows;
  await manage("reject", a, row.id);
  assert.deepEqual((await manage("dashboard")).rows[0].answers, { 1: "B" });
});
test("100 simultaneous students, 3000 saves and 100 submissions in isolated SQLite", async (t) => {
  const { manage, create, join, sync } = await setup(t);
  const a = await create();
  const students = Array.from({ length: 100 }, (_, i) => student(String(i)));
  await Promise.all(
    students.map(async (s) => {
      await join(a, s);
      const answers = {};
      for (let n = 1; n <= 30; n++) {
        answers[n] = "B";
        await sync(s, n, answers);
      }
      await sync(s, 30, answers, true);
    }),
  );
  const { rows } = await manage("dashboard");
  assert.equal(rows.length, 100);
  assert.ok(rows.every((r) => r.done && r.score === 30));
});

test("malformed, oversized and non-JSON requests are client errors", async (t) => {
  const DB = database();
  t.after(() => DB.close());
  const request = (body, type = "application/json") =>
    worker.fetch(new Request("https://example.test/api", {
      method: "POST", headers: { "Content-Type": type }, body,
    }), { DB, SITE_ORIGIN: "https://example.test" });
  assert.equal((await request("{")).status, 400);
  assert.equal((await request("x".repeat(450001))).status, 413);
  assert.equal((await request("{}", "application/json-other")).status, 415);
  const published = await request(JSON.stringify({action: "publish", data: paper}), "application/json; charset=utf-8");
  assert.equal(published.status, 200);
  assert.equal(published.headers.get("cache-control"), "no-store");
});

test("invalid timers and duplicate decisions cannot be silently accepted", async (t) => {
  const {create, join, sync, manage, advance} = await setup(t);
  await assert.rejects(create({ deadline: 0 }));
  const code = await create({ duration: 60000 });
  const guest = student();
  await join(code, guest);
  advance(61000);
  await sync(guest, 1, { 1: "B" });
  const id = (await manage("dashboard")).rows[0].id;
  const results = await Promise.allSettled([manage("accept",code,id),manage("reject",code,id)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
});

test("teacher actions stay scoped and students only receive released content", async t => {
  const {call, manage, create, join, sync} = await setup(t);
  const other = await call("publish", "", "", paper);
  const code = await create();
  const s = student();
  await join(code, s);
  await assert.rejects(call("end", other.admin, code));
  await assert.rejects(call("release", other.admin, code, 7));
  await assert.rejects(call("result", s.result));
  await assert.rejects(sync(s, 1, {1: "D"}));
  await sync(s, 1, {1: "B"}, true);
  const privateResult = await call("result", s.result);
  assert.equal(privateResult.score, null);
  assert.deepEqual(privateResult.questions, []);
  await manage("release", code, 1);
  assert.equal((await call("result", s.result)).score, 1);
  assert.equal((await call("dashboard", other.admin)).rows.length, 0);
});

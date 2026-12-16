import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Flag, RefreshCw } from "lucide-react";
import {
  api,
  storage,
  remember,
  saved,
  secret,
  type Receipt,
  type Batch,
  type Session,
  type Answers,
} from "./api";
import { CopyField } from "./Teacher";

export function Result({ code }: { code: string }) {
  const [record, set] = useState<Receipt>();
  const [error, fail] = useState("");
  const load = useCallback(() => {
    fail("");
    api<Receipt>("result", code)
      .then(set)
      .catch((e) => fail(e.message));
  }, [code]);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <section className="mq-box stack">
      <div className="mq-row spread">
        <span className="eyebrow">Test receipt</span>
        <button onClick={load}>
          <RefreshCw /> Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <CopyField
        label="Private result code · save this for another device"
        value={code}
      />
      {record && (
        <>
          <h2>{record.name}</h2>
          <p>
            {record.batch} · Roll {record.roll}
          </p>
          <h3>
            {record.score === null
              ? "Score not released yet"
              : record.score + " / " + record.total}
          </h3>
          {record.review && (
            <p className="notice">
              Late answers {record.review}
              {record.review === "pending" ? " · Score may change" : ""}
            </p>
          )}
          {record.questions.map((q, i) => (
            <article key={i}>
              <h3>
                {i + 1}. {q.question}
              </h3>
              <p>Your answer · {q.selected || "Skipped"}</p>
              {q.correct && <p>Correct · {q.correct}</p>}
              {q.explanation && <p>{q.explanation}</p>}
            </article>
          ))}
        </>
      )}
    </section>
  );
}

type Info = Batch & { title: string; count: number };
type Sync = {
  done?: boolean;
  now: number;
  conflict?: boolean;
  answers: Answers;
  rev: number;
};
export function Exam({ code }: { code: string }) {
  const [session, set] = useState<Session>();
  const [info, show] = useState<Info>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, mark] = useState(false);
  const identity = useRef({ resume: secret(), result: secret() });
  useEffect(() => {
    let active = true;
    storage(code)
      .then(async (local) => {
        if (!active) return;
        if (local) {
          set(local);
          return;
        }
        mark(true);
        const row = await api<Info>("info", "", code);
        if (active) show(row);
      })
      .catch((e) => fail(e.message));
    return () => {
      active = false;
    };
  }, [code]);
  if (session) return <>{error && <p className="notice" role="alert">{error}</p>}<Player initial={session} /></>;
  return (
    <form
      className="mq-box stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        setBusy(true);
        fail("");
        try {
          const data = {
            name: fields.get("name"),
            roll: fields.get("roll"),
            ...identity.current,
          };
          const started = await api<
            Pick<Session, "paper" | "expires"> & { now: number }
          >("join", "", code, data);
          const s: Session = {
            ...identity.current,
            code,
            paper: started.paper,
            expires: started.expires,
            offset: started.now - Date.now(),
            answers: {},
            marked: [],
            index: 0,
            rev: 0,
            submit: false,
          };
          try { await storage(code, s) } catch { fail("Device storage unavailable. Keep this tab open.") }
          set(s);
          remember("active", [
            ...new Set([...saved<string[]>("active", []), code]),
          ]);
        } catch (e) {
          fail((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="eyebrow">Class test · {code}</span>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {info ? (
        <>
          <h2>{info.title}</h2>
          <p>
            {info.label} · {info.count} questions ·{" "}
            {info.duration
              ? info.duration / 60000 + " minutes"
              : info.deadline
                ? "Due " + new Date(info.deadline).toLocaleString()
                : "No timer"}
          </p>
          {info.start > Date.now() && (
            <p>Starts {new Date(info.start).toLocaleString()}</p>
          )}
          <label>
            Full name
            <input name="name" autoComplete="off" maxLength={100} required />
          </label>
          <label>
            Roll number
            <input name="roll" maxLength={48} autoComplete="off" required />
          </label>
          <p>
            Your name, roll number and answers will be shared with the teacher.
            Use this browser to resume. The timer keeps running.
          </p>
          <button
            className="primary"
            disabled={!ready || busy || !!info.locked || !!info.closed || !!(info.deadline && info.deadline<=Date.now())}
          >
            {info.locked ? "Entries closed" : "Start test"} <ArrowRight />
          </button>
        </>
      ) : (
        !error && <p>Opening test…</p>
      )}
    </form>
  );
}

function Player({ initial }: { initial: Session }) {
  const [s, set] = useState(initial);
  const live = useRef(initial);
  const [clock, tick] = useState(Date.now);
  const [status, report] = useState("Checking saved answers…");
  const [warning, warn] = useState("");
  const [receipt, finish] = useState("");
  const saving = useRef(false);
  const repeat = useRef(false);
  const completed = useRef(false);
  const writes = useRef(Promise.resolve());
  const remaining =
    s.expires === null
      ? null
      : Math.max(0, Math.ceil((s.expires - clock - s.offset) / 1000));
  const locked = s.submit || remaining === 0;
  const q = s.paper.questions[s.index];
  const count = Object.keys(s.answers).length;
  const persist = useCallback((next: Session) => {
    live.current = next;
    set(next);
    writes.current = writes.current
      .then(async () => {
        await storage(next.code, next);
      })
      .catch(() => warn("Device storage failed. Do not refresh until synced."));
  }, []);
  const sync = useCallback(
    async function send() {
      if(completed.current)return;
      if (saving.current) {
        repeat.current = true;
        return;
      }
      const snapshot = live.current;
      saving.current = true;
      try {
        const { resume, rev, answers, submit, code, result } = snapshot;
        const response = await api<Sync>("sync", resume, code, {
          rev,
          answers,
          submit,
        });
        if (response.done) {
          if (live.current.rev !== rev) {
            repeat.current = true;
            return;
          }
          completed.current=true;
          finish(result);
          await writes.current;
          await storage(code, null);
          remember(
            "active",
            saved<string[]>("active", []).filter((k) => k !== code),
          );
          remember("results", [
            { name: snapshot.paper.name, code: result },
            ...saved<{ name: string; code: string }[]>("results", []).filter(
              (x) => x.code !== result,
            ),
          ]);
          location.replace("#result=" + result);
          return;
        }
        if (response.conflict) {
          persist({
            ...live.current,
            rev: response.rev,
            answers: response.answers,
            submit: false,
          });
          warn(
            "Answers changed in another tab. Review the synced answers before submitting.",
          );
        }
        if (live.current.rev === rev) report("Synced");
      } catch {
        report("Pending sync · keep this browser open");
        await writes.current;
        if(!completed.current && live.current.rev===snapshot.rev) report("Device copy · sync pending");
      } finally {
        saving.current = false;
        if (repeat.current) {
          repeat.current = false;
          void send();
        }
      }
    },
    [persist],
  );
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 1000);
    const check = setInterval(sync, 30000);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(interval);
      clearInterval(check);
      window.removeEventListener("online", sync);
    };
  }, [sync]);
  useEffect(() => {
    void sync();
  }, [s.rev, s.submit, sync]);
  useEffect(() => {
    if (remaining === 0 && !s.submit) persist({ ...s, submit: true });
  }, [remaining, s, persist]);
  function choose(option?: string) {
    if (locked) return;
    const answers = { ...s.answers };
    if (option) answers[q.id] = option;
    else delete answers[q.id];
    report("Saving…");
    persist({ ...s, answers, rev: s.rev + 1 });
  }
  const jump = (index: number) => persist({ ...s, index });
  if (receipt) return <Result code={receipt} />;
  return (
    <div className="stack">
      <section className="exam-top mq-row spread">
        <div>
          <strong>{s.paper.name}</strong>
          <p>
            {count} of {s.paper.questions.length} answered
          </p>
        </div>
        <div>
          <strong>
            {remaining === null
              ? "No timer"
              : Math.floor(remaining / 60) +
                ":" +
                String(remaining % 60).padStart(2, "0")}
          </strong>
          <p role="status">{status}</p>
        </div>
        <button onClick={() => sync()}>
          <RefreshCw /> Sync
        </button>
      </section>
      {warning && (
        <p role="alert" className="notice">
          {warning}
        </p>
      )}
      {locked ? (
        <section className="mq-box stack">
          <h2>Waiting for submission receipt</h2>
          <p>
            Answers are locked. Reconnect to complete submission. Late changes
            go to your teacher for review.
          </p>
        </section>
      ) : (
        <>
          <section className="mq-box stack">
            <span className="eyebrow">
              Question {s.index + 1} / {s.paper.questions.length}
            </span>
            <h2>{q.question}</h2>
            {q.options.map((o) => (
              <button
                className="choice"
                aria-pressed={s.answers[q.id] === o.id}
                key={o.id}
                onClick={() => choose(o.id)}
              >
                <span>{o.id}</span>
                {o.text}
              </button>
            ))}
            <div className="mq-row spread">
              <button disabled={!s.index} onClick={() => jump(s.index - 1)}>
                Previous
              </button>
              <button onClick={() => choose()}>Clear answer</button>
              <button
                aria-pressed={s.marked.includes(q.id)}
                onClick={() =>
                  persist({
                    ...s,
                    marked: s.marked.includes(q.id)
                      ? s.marked.filter((id) => id !== q.id)
                      : [...s.marked, q.id],
                  })
                }
              >
                <Flag />{" "}
                {s.marked.includes(q.id) ? "Marked" : "Mark for review"}
              </button>
              <button
                className="primary"
                disabled={s.index === s.paper.questions.length - 1}
                onClick={() => jump(s.index + 1)}
              >
                {s.answers[q.id] ? "Next" : "Skip"} <ArrowRight />
              </button>
            </div>
          </section>
          <section className="mq-box stack">
            <h3>Question navigator</h3>
            <div className="mq-row">
              {s.paper.questions.map((item, i) => (
                <button
                  key={item.id}
                  aria-current={s.index === i ? "step" : undefined}
                  aria-label={
                    "Question " +
                    (i + 1) +
                    (s.answers[item.id] ? " answered" : " unanswered") +
                    (s.marked.includes(item.id) ? " marked" : "")
                  }
                  onClick={() => jump(i)}
                >
                  {i + 1}
                  {s.answers[item.id] ? " ✓" : ""}
                  {s.marked.includes(item.id) ? " ⚑" : ""}
                </button>
              ))}
            </div>
            <p>✓ Answered · ⚑ Marked for review</p>
            <button
              className="primary"
              onClick={() => {
                if (
                  confirm(
                    "Submit now? " +
                      (s.paper.questions.length - count) +
                      " unanswered and " +
                      s.marked.length +
                      " marked for review. You cannot edit after submitting.",
                  )
                )
                  persist({ ...s, submit: true });
              }}
            >
              Submit test
            </button>
          </section>
        </>
      )}
    </div>
  );
}

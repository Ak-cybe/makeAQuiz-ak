import { useEffect, useState } from "react";
import {
  Brain,
  ChevronRight,

  ArrowUpRight,
  ArrowRight,
  Plus,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/effects/ThemeToggle";

import type { QuizCategory } from "@/types/quiz";
import {
  api,
  home,
  link,
  endpoint,
  register,
  saved,
  remember,
  storage,
  type Ticket,
} from "./api";
import { encodePractice,decodePractice } from "./portable";
import { CopyField, Teacher } from "./Teacher";
import { Exam, Result } from "./Exam";
import "./classroom.css";

type Props = {
  quizzes: QuizCategory[];
  create: () => void;
  library: () => void;
  play: (q: QuizCategory) => void;
};
const route = () => location.hash.slice(1) || location.search.slice(1);
export function Classroom(props: Props) {
  const [path, setPath] = useState(route);
  useEffect(() => {
    const update = () => {
      setPath(route());
      setCode("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [page, id = ""] = path.split("=");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState<{id:string,value:string}>();
  const [ticket, setTicket] = useState<Ticket>();
  const [local, setLocal] = useState(0);
  const quiz = props.quizzes.find((q) => q.id === id);
  const mine = saved<Ticket[]>("my", []);
  const receipts = saved<{ name: string; code: string }[]>("results", []);
  const ongoing = saved<string[]>("active", []);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  function open(t: Ticket) {
    setTicket(t);
    location.hash = "admin=" + t.admin;
    register(t);
  }
  const action = (kind: string, heading: string, placeholder: string) => (
    <form
      className="mq-box stack"
      onSubmit={(e) => {
        e.preventDefault();
        const value = code.trim().toLowerCase();
        if (kind === "recover")
          run(async () => open(await api<Ticket>("recover", value)));
        else if (/^[a-z0-9]+$/.test(value)) location.hash = kind + "=" + value;
        else toast.error("Enter just the code, without the link.");
      }}
    >
      <h2>{heading}</h2>
      <label>
        {placeholder}
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          maxLength={80}
          autoComplete="off"
        />
      </label>
      <button className="primary" disabled={busy}>
        Continue <ArrowRight />
      </button>
    </form>
  );
  const startPractice = (q: QuizCategory) => {
    history.replaceState(null, "", home);
    props.play(q);
  };
  const tools = (
    <div className="mq-row">
      <a href="#my">My quizzes</a>
      {endpoint && <a href="#lookup">Results</a>}
      <ThemeToggle />
    </div>
  );
  let body;
  if (page === "admin" && id)
    body = (
      <Teacher
        key={id}
        admin={id}
        recovery={ticket?.admin === id ? ticket.recovery : undefined}
      />
    );
  else if (page === "join" && id) body = <Exam key={id} code={id} />;
  else if (page === "result" && id) body = <Result key={id} code={id} />;
  else if ((page === "practice" || page === "study") && id)
    body = (
      <div className="mq-box stack">
        <span className="eyebrow">Practice link</span>
        <h2>Ready to practise?</h2>
        <p>
          No name or roll number needed. Your progress stays on this browser.
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if(page==="study"){
                try{startPractice(await decodePractice(id))}
                catch{toast.error("This practice link may be incomplete. Ask for the full link or try a recent browser.")}
                return
              }
              const q = await api<QuizCategory>("practice", "", id);
              startPractice({
                ...q,
                id: "link-" + id,
                icon: "BookOpen",
                color: "from-indigo-500 to-purple-400",
              });
            })
          }
        >
          Start practice <ArrowRight />
        </button>
      </div>
    );
  else if (page === "preview" && quiz)
    body = (
      <section className="mq-box stack">
        <span className="eyebrow">Saved on this browser</span>
        <h2>{quiz.name}</h2>
        <p>
          {quiz.questions.length} questions · Review before sharing.
        </p>
        <div className="mq-row">
          <button onClick={() => startPractice(quiz)}>Practise now</button>
          {endpoint && <button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => open(await api<Ticket>("publish", "", "", quiz)))
            }
          >
            Publish for class <ArrowUpRight />
          </button>}
        </div>
        {!endpoint && <>
          <p>Practice only. Anyone with this link can read the questions and answers. It cannot be revoked. Never share a private test here.</p>
          {shared?.id === quiz.id ? <CopyField label="Practice link" value={shared.value}/> : <button disabled={busy} className="primary" onClick={()=>run(async()=>{setShared({id:quiz.id,value:link("study",await encodePractice(quiz))})})}>Create practice link</button>}
        </>}
        {quiz.questions.map((q, i) => (
          <details key={q.id}>
            <summary>
              {i + 1}. {q.question}
            </summary>
            {q.options.map((o) => (
              <p key={o.id}>
                {o.id}. {o.text} {o.id === q.correctAnswer ? "✓" : ""}
              </p>
            ))}
            <p>{q.explanation}</p>
          </details>
        ))}
      </section>
    );
  else if (page === "my")
    body = (
      <div className="stack" key={local}>
        <section className="mq-box stack">
          <div className="mq-row spread">
            <h2>My quizzes</h2>
            <button className="primary" onClick={props.create}>
              <Plus /> Create quiz
            </button>
          </div>
          {mine.map((t) => (
            <a key={t.id} className="list-item" href={"#admin=" + t.admin}>
              {t.name} · Teacher dashboard <ChevronRight />
            </a>
          ))}
          {props.quizzes.map((q) => (
            <a key={q.id} className="list-item" href={"#preview=" + q.id}>
              {q.name} · Local copy <ChevronRight />
            </a>
          ))}
          {!mine.length && !props.quizzes.length && (
            <p>Quizzes you create here will appear on this device.</p>
          )}
          {ongoing.map((k) => (
            <a className="list-item" key={k} href={"#join=" + k}>
              Resume test · {k} <ChevronRight />
            </a>
          ))}
          {endpoint && <button
            onClick={() =>
              run(async () => {
                if (
                  !confirm(
                    "Remove saved teacher access, result codes and unfinished tests from this browser? Unsynced answers will be lost. Keep your recovery keys first.",
                  )
                )
                  return;
                await Promise.all(ongoing.map((k) => storage(k, null)));
                for (const k of ["my", "results", "active"]) remember(k, []);
                setTicket(undefined);
                setLocal((x) => x + 1);
              })
            }
          >
            Forget classroom access on this device
          </button>}
        </section>
        {endpoint && action(
          "recover",
          "Recover a quiz",
          "Secret recovery key (replaces the old admin link)",
        )}
      </div>
    );
  else if (page === "lookup")
    body = (
      <div className="stack">
        {action("result", "Find your result", "Private result code")}
        {receipts.map((t) => (
          <a key={t.code} className="list-item" href={"#result=" + t.code}>
            {t.name} <ChevronRight />
          </a>
        ))}
      </div>
    );
  else if (page === "enter")
    body = action("join", "Join a class test", "Batch code");
  else body = <button onClick={props.library}>Back to categories</button>;
  return (
    <div className="mq">
      <header className="gradient-hero text-white">
        <div className="mq-row spread shell">
          <button className="brand" onClick={props.library} aria-label="Back to categories"><Brain /> MakeAQuiz</button>
          {tools}
        </div>
      </header>
      <main className={"shell stack " + (page ? "inner" : "")}>
        {!endpoint && !["my","preview","study"].includes(page) && (
          <p className="notice">
            Practice is available. Shared tests need a{" "}
            <a href="https://github.com/Ak-cybe/makeAQuiz-ak#classroom-setup">
              classroom API connection
            </a>
            .
          </p>
        )}
        {body}
      </main>
    </div>
  );
}

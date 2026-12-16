import { useEffect, useRef, useState } from "react";
import {
  Brain,
  Users,
  Copy,
  Trophy,
  CheckCircle2,
  ArrowLeft,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/effects/ThemeToggle";
import { quizCategories } from "@/data/quizData";
import type { QuizCategory } from "@/types/quiz";
import { link } from "@/classroom/api";
import {
  normalizeCode,
  validCode,
  roomCode,
  LIMIT,
  type Snapshot,
} from "./game";
import type { Settings, connect } from "./network";

type Props = {
  quizzes: QuizCategory[];
  exit: () => void;
  create: (name: string, capacity: number) => void;
  initialName?: string;
  initialCapacity?: number;
  selected?: string;
};
function identity(code: string) {
  const key = "maq:group:" + code;
  try {
    const id = sessionStorage.getItem(key) || crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function GroupQuiz({
  quizzes,
  exit,
  create,
  selected,
  initialName,
  initialCapacity = LIMIT,
}: Props) {
  const initial = location.hash.startsWith("#group=")
    ? normalizeCode(location.hash.slice(7))
    : "";
  const available = [...quizzes].reverse().concat(quizCategories);
  const [quizId, setQuizId] = useState(selected || available[0]?.id);
  const [code, setCode] = useState(initial);
  const [name, setName] = useState(initialName || "");
  const [size, setSize] = useState(String(initialCapacity));
  const capacity = Number(size);
  const validSize = Number.isInteger(capacity) && capacity >= 2 && capacity <= LIMIT;
  const [hosting, setHosting] = useState(!initial);
  const [settings, setSettings] = useState<Settings>();
  const [screen, setScreen] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [time, setTime] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const channel = useRef<ReturnType<typeof connect>>();
  const deadline = useRef(0);
  const quiz = available.find((q) => q.id === quizId);
  const active = !!settings;
  useEffect(() => {
    if (!settings) return;
    let live = true;
    const fail = (message: string) => {
      if (!live) return;
      setError(message);
      setSettings(undefined);
      setStatus("");
      setScreen((old) => (old?.phase === "results" ? old : undefined));
    };
    import("./network")
      .then(({ connect }) => {
        if (!live) return;
        channel.current = connect(settings, {
          error: fail,
          status: setStatus,
          state(view) {
            if (!live) return;
            setScreen(view);
            setWaiting(false);
            deadline.current = Date.now() + view.timeLeft;
            setTime(Math.ceil(view.timeLeft / 1000));
          },
        });
      })
      .catch(() => fail("Unable to load group play. Reconnect and try again."));
    const interval = window.setInterval(
      () =>
        setTime(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))),
      250,
    );
    function beforeUnload(e: BeforeUnloadEvent) {
      if (settings?.quiz) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function onPageHide(event: PageTransitionEvent) {
      channel.current?.close();
      if (event.persisted) fail("This session was paused. Rejoin the room to continue.");
    }
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      live = false;
      clearInterval(interval);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", beforeUnload);
      channel.current?.close();
      channel.current = undefined;
    };
  }, [settings]);
  function leave() {
    if (
      active &&
      screen?.phase !== "results" &&
      !confirm(hosting ? "End this room for all players?" : "Leave this group?")
    )
      return;
    setSettings(undefined);
    exit();
  }
  function begin() {
    setError("");
    if (!name.trim()) {
      setError("Enter a nickname.");
      return;
    }
    if (hosting && !validSize) {
      setError(`Enter a whole number from 2 to ${LIMIT}.`);
      return;
    }
    const pin = hosting ? roomCode() : normalizeCode(code);
    if (!validCode(pin)) {
      setError("Enter the 8-character code shown by your host.");
      return;
    }
    if (hosting && (!quiz || !quiz.questions.length)) {
      setError("Choose a quiz with at least one question.");
      return;
    }
    if (!hosting) history.replaceState(null, "", link("group", pin));
    setSettings({
      code: pin,
      name: name.trim(),
      quiz: hosting ? quiz : undefined,
      identity: identity(pin),
      capacity: hosting ? capacity : undefined,
    });
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Select and copy the code manually.");
    }
  }
  const solution = screen?.solution;
  const results = screen?.phase === "results";
  const lobby = screen?.phase === "lobby";
  const players = screen?.players || [];
  const connected = players.filter((p) => p.connected).length;
  const leaders = players.filter((p) => p.score === players[0]?.score);
  return (
    <div className="mq">
      <header className="gradient-hero text-white">
        <div className="shell mq-row spread">
          <button className="brand" onClick={leave}>
            <Brain /> Group Quiz
          </button>
          <div className="mq-row">
            <ThemeToggle />
            <button
              className="inline-flex items-center gap-1 font-medium"
              onClick={leave}
            >
              <ArrowLeft className="h-4 w-4" />
              {active ? (hosting ? "End room" : "Leave") : "Back"}
            </button>
          </div>
        </div>
      </header>
      <main className="shell stack inner">
        {error && !results && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="notice">
            {status}
          </p>
        )}
        {!active && !results ? (
          <form
            className="mq-box stack"
            onSubmit={(e) => {
              e.preventDefault();
              begin();
            }}
          >
            <div className="mq-row">
              <button
                type="button"
                aria-pressed={hosting}
                onClick={() => {
                  setHosting(true);
                  setError("");
                  history.replaceState(null, "", location.pathname + "#group");
                }}
              >
                <Users /> Host quiz
              </button>
              <button
                type="button"
                aria-pressed={!hosting}
                onClick={() => {
                  setHosting(false);
                  setError("");
                }}
              >
                Join with code
              </button>
            </div>
            <h2>{hosting ? "Start a group quiz" : "Join a group quiz"}</h2>
            <label>
              Nickname
              <input
                autoComplete="off"
                maxLength={24}
                placeholder="Your display name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {hosting ? (
              <>
                <label>
                  Choose a quiz
                  <select
                    value={quizId}
                    onChange={(e) => setQuizId(e.target.value)}
                  >
                    {available.map((q) => (
                      <option value={q.id} key={q.id}>
                        {q.name} · {q.questions.length} questions
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => create(name, validSize ? capacity : initialCapacity)}>
                  <Plus /> Create a new quiz
                </button>
                <label>
                  Total players (including you)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={2}
                    max={LIMIT}
                    step={1}
                    required
                    aria-describedby="group-size-hint"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                  />
                </label>
                <p id="group-size-hint">
                  Enter 2–{LIMIT} players.{" "}
                  {validSize && (
                    <>Invite up to {capacity - 1} {capacity === 2 ? "friend" : "friends"}. </>
                  )}
                  You can start as soon as one joins. Keep this tab open.
                  Everyone gets{" "}
                  {Math.max(5, Math.min(600, quiz?.timePerQuestion || 30))}{" "}
                  seconds per question.
                </p>
              </>
            ) : (
              <label>
                Group code
                <input
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="8-character code or invite link"
                  required
                  value={code}
                  maxLength={512}
                  onChange={(e) => setCode(normalizeCode(e.target.value))}
                />
              </label>
            )}
            <p>
              Use a nickname. Players see names and scores. PeerJS connects
              browsers for this live session. Only join groups you trust.
            </p>
            <button className="primary" type="submit">
              {hosting ? "Create group" : "Join group"}
            </button>
          </form>
        ) : !screen ? (
          <section className="mq-box stack">
            <h2>{hosting ? "Creating group…" : "Connecting to your host…"}</h2>
            <p>Keep this tab open while connecting.</p>
            <button onClick={() => setSettings(undefined)}>Cancel</button>
          </section>
        ) : (
          <>
            {lobby && settings && (
              <section className="mq-box stack">
                <div className="mq-row spread">
                  <h2>{screen.title}</h2>
                  <span className="eyebrow">{screen.total} questions</span>
                </div>
                <p>Group code</p>
                <strong className="text-2xl sm:text-5xl font-black tracking-widest text-primary select-all">
                  {settings.code}
                </strong>
                <div className="mq-row">
                  <button onClick={() => copy(settings.code)}>
                    <Copy /> Copy code
                  </button>
                  <button onClick={() => copy(link("group", settings.code))}>
                    <Copy /> Copy invite link
                  </button>
                </div>
                <p>
                  {hosting
                    ? "Ask friends to open Group Quiz, choose Join with code and enter this code. New players cannot join after the start."
                    : "Waiting for the host to start."}
                </p>
                {hosting && (
                  <button
                    className="primary"
                    disabled={connected < 2}
                    onClick={() => channel.current?.advance()}
                  >
                    Start quiz ({connected}/{screen.capacity})
                  </button>
                )}
              </section>
            )}
            {screen.question && (
              <section className="mq-box stack">
                <div className="mq-row spread">
                  <span className="eyebrow">
                    Question {screen.index + 1} of {screen.total}
                  </span>
                  <strong>{solution ? "Round complete" : time + "s"}</strong>
                </div>
                <h2>{screen.question.text}</h2>
                {screen.question.options.map((o) => (
                  <button
                    key={o.id}
                    className="choice disabled:!opacity-100"
                    aria-pressed={screen.choice === o.id}
                    disabled={!!screen.choice || !!solution || !time || waiting}
                    onClick={() => {
                      setWaiting(true);
                      channel.current?.answer(screen.index, o.id);
                    }}
                  >
                    <span>{o.id}</span>
                    {o.text}
                    {solution?.answer === o.id && (
                      <CheckCircle2 className="text-success" />
                    )}
                  </button>
                ))}
                {solution ? (
                  <div className="notice">
                    <strong>
                      {screen.choice === solution.answer
                        ? "Correct! +1 point"
                        : screen.choice
                          ? "Incorrect"
                          : "No answer"}{" "}
                      · Answer {solution.answer}
                    </strong>
                    <p>{solution.explanation}</p>
                  </div>
                ) : (
                  <p role="status">
                    {screen.choice
                      ? "Answer locked. "
                      : waiting
                        ? "Sending… "
                        : ""}
                    {players.filter((p) => p.connected && p.answered).length} of{" "}
                    {connected} answered
                  </p>
                )}
                {hosting && solution ? (
                  <button
                    className="primary"
                    onClick={() => channel.current?.advance()}
                  >
                    {screen.index + 1 === screen.total
                      ? "Show final results"
                      : "Next question"}
                  </button>
                ) : solution ? (
                  <p>Waiting for the host to continue.</p>
                ) : hosting && screen.choice ? (
                  <button
                    onClick={() => {
                      if (confirm("End the round for everyone now?"))
                        channel.current?.advance();
                    }}
                  >
                    End round early
                  </button>
                ) : null}
              </section>
            )}
            <section className="mq-box stack">
              <div className="mq-row">
                <Trophy className="text-primary" />
                <h2>
                  {lobby
                    ? `Players (${connected}/${screen.capacity})`
                    : results
                      ? "Final leaderboard"
                      : "Live scores"}
                </h2>
              </div>
              {results && (
                <div className="notice">
                  <strong>
                    {leaders.length > 1 ? "Tie" : "Winner"} ·{" "}
                    {leaders.map((m) => m.name).join(", ")}
                  </strong>{" "}
                  · {leaders[0]?.score}/{screen.total}
                </div>
              )}
              {players.map((m) => (
                <div key={m.name} className="mq-row spread border-b pb-3">
                  <strong>
                    {!lobby &&
                      players.findIndex((p) => p.score === m.score) + 1 + ". "}
                    {m.name}
                    {m.me ? " (you)" : ""}
                    {m.host ? " · Host" : ""}
                  </strong>
                  <span>
                    {!m.connected
                      ? "Offline"
                      : lobby
                        ? "Ready"
                        : m.score + " pt" + (m.score === 1 ? "" : "s")}
                  </span>
                </div>
              ))}
              {results && (
                <button className="primary" onClick={leave}>
                  Back to quizzes
                </button>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

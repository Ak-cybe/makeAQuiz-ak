import { useEffect, useRef, useState } from "react";
import { Brain, Users, Copy, Trophy, ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/effects/ThemeToggle";
import { quizCategories } from "@/data/quizData";
import type { QuizCategory, QuizQuestion, UserAnswer } from "@/types/quiz";
import { QuizPlayerView } from "@/pages/QuizPlayer";
import { QuizResults } from "@/pages/QuizResults";
import { useSoundEffects } from "@/hooks/useSoundEffects";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { link } from "@/classroom/api";
import {
  normalizeCode,
  validCode,
  roundSeconds,
  roomCode,
  LIMIT,
  type Snapshot,
} from "./game";
import type { Settings, connect } from "./network";

const primary =
  "h-14 w-full gradient-primary text-lg font-bold text-white shadow-lg hover:shadow-xl";

function questionFor(screen: Snapshot): QuizQuestion {
  return {
    id: screen.index + 1,
    question: screen.question.text,
    options: screen.question.options,
    correctAnswer: screen.solution?.answer ?? "",
    explanation: screen.solution?.explanation ?? "",
  };
}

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
  const validSize =
    Number.isInteger(capacity) && capacity >= 2 && capacity <= LIMIT;
  const [hosting, setHosting] = useState(!initial);
  const [settings, setSettings] = useState<Settings>();
  const [screen, setScreen] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [time, setTime] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const { play } = useSoundEffects();
  const reviewedRoom = useRef<string>();
  const reviewed = useRef(
    new Map<number, { question: QuizQuestion; answer: UserAnswer }>(),
  );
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
            // Only remember rounds after the host has revealed the solution.
            if (
              view.phase === "review" &&
              view.question &&
              view.solution &&
              !reviewed.current.has(view.index)
            ) {
              const question = questionFor(view);
              const answer = {
                questionId: question.id,
                selectedAnswer: view.choice ?? null,
                isCorrect: view.choice === view.solution.answer,
                timeTaken: view.roundTime,
              };
              reviewed.current.set(view.index, { question, answer });
              if (view.choice) play(answer.isCorrect ? "correct" : "incorrect");
            }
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
      if (event.persisted)
        fail("This session was paused. Rejoin the room to continue.");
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
  }, [settings, play]);

  const step =
    screen?.phase === "results"
      ? "results"
      : screen?.phase === "lobby"
        ? "lobby"
        : screen?.index;
  useEffect(() => {
    if (step !== undefined) window.scrollTo(0, 0);
  }, [step]);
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
    if (reviewedRoom.current !== pin) reviewed.current.clear();
    reviewedRoom.current = pin;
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
  const results = screen?.phase === "results";
  const lobby = screen?.phase === "lobby";
  const players = screen?.players ?? [];
  const connected = players.filter((p) => p.connected).length;
  const leaders = players.filter((p) => p.score === players[0]?.score);
  const leaderboard = screen && (
    <Card className="mb-8 overflow-hidden border-0 shadow-lg">
      <div className="h-1 gradient-hero" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            {lobby ? (
              <Users className="h-5 w-5" />
            ) : (
              <Trophy className="h-5 w-5" />
            )}
          </div>
          {lobby
            ? `Players (${connected}/${screen.capacity})`
            : results
              ? "Final leaderboard"
              : "Live scores"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {results && (
          <div className="mb-4 rounded-xl bg-primary/10 p-4 font-bold text-primary break-words">
            {leaders.length > 1 ? "Tie" : "Winner"} ·{" "}
            {leaders.map((m) => m.name).join(", ")} · {leaders[0]?.score}/
            {screen.total}
          </div>
        )}
        <div className="divide-y">
          {players.map((m) => (
            <div
              key={m.name}
              className="flex items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0 break-words font-semibold">
                {!lobby &&
                  players.findIndex((p) => p.score === m.score) + 1 + ". "}
                {m.name}
                {m.me ? " (you)" : ""}
                {m.host ? " · Host" : ""}
              </span>
              <Badge variant="secondary" className="shrink-0">
                {!m.connected
                  ? "Offline"
                  : lobby
                    ? "Ready"
                    : m.score + " pt" + (m.score === 1 ? "" : "s")}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );

  if (results) {
    const review = Array.from(reviewed.current.values());
    return (
      <QuizResults
        category={{
          name: screen.title,
          questions: review.map((item) => item.question),
        }}
        attempt={{
          score: players.find((p) => p.me)?.score ?? 0,
          totalQuestions: screen.total,
          timeTaken: screen.timeTaken,
          answers: review.map((item) => item.answer),
        }}
        leaderboard={leaderboard}
        onGoHome={leave}
      />
    );
  }

  if (screen?.question) {
    const revealed = !!screen.solution;
    const timeRemaining = revealed
      ? Math.max(0, screen.seconds - screen.roundTime)
      : time;
    const answered = players.filter((p) => p.connected && p.answered).length;
    return (
      <QuizPlayerView
        title={screen.title}
        total={screen.total}
        seconds={screen.seconds}
        currentQuestionIndex={screen.index}
        currentQuestion={questionFor(screen)}
        selectedAnswer={screen.choice ?? null}
        answered={screen.answeredCount}
        isAnswered={revealed}
        locked={!!screen.choice || !time || waiting}
        hint={
          screen.choice
            ? "Answer locked. Waiting for the round to finish."
            : waiting
              ? "Sending…"
              : undefined
        }
        timer={{
          timeRemaining,
          percentage: Math.min(100, (timeRemaining / screen.seconds) * 100),
          isWarning: !revealed && timeRemaining <= 5,
          isCritical: !revealed && timeRemaining <= 3,
        }}
        handleSelectAnswer={(id) => {
          setWaiting(true);
          channel.current?.answer(screen.index, id);
        }}
        handleNext={hosting ? () => channel.current?.advance(screen) : undefined}
        quitLabel={hosting ? "End room" : "Leave"}
        onQuit={leave}
        headerAction={<ThemeToggle className="rounded-full" />}
      >
        <div className="mx-auto max-w-3xl px-4 pb-8">
          {status && (
            <p role="status" className="mb-4 text-muted-foreground">
              {status}
            </p>
          )}
          {revealed ? (
            !hosting && (
              <p
                role="status"
                className="mb-6 rounded-xl bg-muted/50 p-4 text-center text-muted-foreground"
              >
                Waiting for the host to continue.
              </p>
            )
          ) : (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <span role="status" className="text-sm text-muted-foreground">
                {answered} of {connected} answered
              </span>
              {hosting && screen.choice && (
                <Button
                  variant="outline"
                  onClick={() => {
                    if (confirm("End the round for everyone now?"))
                      channel.current?.advance(screen);
                  }}
                >
                  End round early
                </Button>
              )}
            </div>
          )}
          {leaderboard}
        </div>
      </QuizPlayerView>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-3xl px-4 py-8">
        <header className="mb-6 flex items-center justify-between gap-2">
          <button className="flex items-center gap-3 text-left" onClick={leave}>
            <span className="rounded-xl gradient-primary p-2 text-white">
              <Brain className="h-5 w-5" />
            </span>
            <span className="text-xl font-bold sm:text-2xl">Group Quiz</span>
          </button>
          <div className="flex items-center gap-1">
            <ThemeToggle className="rounded-full" />
            <Button variant="outline" size="sm" onClick={leave}>
              <ArrowLeft className="mr-1 h-4 w-4" />
              {active ? (hosting ? "End room" : "Leave") : "Back"}
            </Button>
          </div>
        </header>
        {error && (
          <p className="mb-4 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {status && (
          <p className="mb-4 text-sm text-muted-foreground" role="status">
            {status}
          </p>
        )}
        <Card className="mb-6 overflow-hidden border-0 shadow-xl">
          <div className="h-1 gradient-hero" />
          <CardContent className="space-y-5 p-6">
            {!active ? (
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  begin();
                }}
              >
                <Tabs
                  value={hosting ? "host" : "join"}
                  onValueChange={(mode) => {
                    setHosting(mode === "host");
                    setError("");
                    if (mode === "host")
                      history.replaceState(
                        null,
                        "",
                        location.pathname + "#group",
                      );
                  }}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="host">
                      <Users className="mr-2 h-4 w-4" />
                      Host quiz
                    </TabsTrigger>
                    <TabsTrigger value="join">Join with code</TabsTrigger>
                  </TabsList>
                </Tabs>
                <h2 className="text-xl font-bold">
                  {hosting ? "Start a group quiz" : "Join a group quiz"}
                </h2>
                <div className="space-y-2">
                  <Label htmlFor="group-name">Nickname</Label>
                  <Input
                    id="group-name"
                    autoComplete="off"
                    maxLength={24}
                    placeholder="Your display name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                {hosting ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="group-quiz">Choose a quiz</Label>
                      <select
                        id="group-quiz"
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={quizId}
                        onChange={(e) => setQuizId(e.target.value)}
                      >
                        {available.map((q) => (
                          <option value={q.id} key={q.id}>
                            {q.name} · {q.questions.length} questions
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="outline"
                        type="button"
                        onClick={() =>
                          create(name, validSize ? capacity : initialCapacity)
                        }
                      >
                        <Plus className="mr-1 h-4 w-4" /> Create a new quiz
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="group-size">
                        Total players (including you)
                      </Label>
                      <Input
                        id="group-size"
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
                      <p
                        id="group-size-hint"
                        className="text-sm text-muted-foreground"
                      >
                        Enter 2–{LIMIT} players.{" "}
                        {validSize &&
                          `Invite up to ${capacity - 1} ${capacity === 2 ? "friend" : "friends"}. `}
                        You can start as soon as one joins. Keep this tab open.
                        Everyone gets {roundSeconds(quiz?.timePerQuestion)}{" "}
                        seconds per question.
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="group-code">Group code</Label>
                    <Input
                      id="group-code"
                      autoComplete="off"
                      autoCapitalize="characters"
                      placeholder="8-character code or invite link"
                      required
                      value={code}
                      maxLength={512}
                      onChange={(e) => setCode(normalizeCode(e.target.value))}
                    />
                  </div>
                )}
                <p className="text-sm text-muted-foreground">
                  Use a nickname. Players see names and scores. PeerJS connects
                  browsers for this live session. Only join groups you trust.
                </p>
                <Button type="submit" size="lg" className={primary}>
                  {hosting ? "Create group" : "Join group"}
                </Button>
              </form>
            ) : !screen ? (
              <>
                <h2 className="text-xl font-bold">
                  {hosting ? "Creating group…" : "Connecting to your host…"}
                </h2>
                <p>Keep this tab open while connecting.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setStatus("");
                    setSettings(undefined);
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-bold break-words">
                    {screen.title}
                  </h2>
                  <Badge variant="secondary">{screen.total} questions</Badge>
                </div>
                <div className="rounded-xl bg-primary/10 p-4 text-center">
                  <p className="mb-2 text-sm text-muted-foreground">
                    Group code
                  </p>
                  <strong className="select-all text-2xl font-black tracking-widest text-primary sm:text-5xl">
                    {settings.code}
                  </strong>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => copy(settings.code)}>
                    <Copy className="mr-2 h-4 w-4" />
                    Copy code
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => copy(link("group", settings.code))}
                  >
                    <Copy className="mr-2 h-4 w-4" />
                    Copy invite link
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground">
                  {hosting
                    ? "Ask friends to open Group Quiz, choose Join with code and enter this code. New players cannot join after the start."
                    : "Waiting for the host to start."}
                </p>
                {hosting && (
                  <Button
                    className={primary}
                    size="lg"
                    disabled={connected < 2}
                    onClick={() => channel.current?.advance(screen)}
                  >
                    Start quiz ({connected}/{screen.capacity})
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
        {lobby && leaderboard}
      </main>
    </div>
  );
}

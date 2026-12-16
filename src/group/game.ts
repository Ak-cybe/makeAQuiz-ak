import type { QuizCategory, QuizOption } from "@/types/quiz";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const normalizeCode = (text: string) =>
  text
    .split(/#group=/i)
    .pop()!
    .toUpperCase()
    .replace(/[\s-]/g, "");
export const validCode = (text: string) => /^[A-HJ-NP-Z2-9]{8}$/.test(text);
export const roomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (n) => alphabet[n % alphabet.length],
  ).join("");
export const HOST = "host";
export const LIMIT = 50;

type Member = {
  name: string;
  score: number;
  answeredCount: number;
  timeTaken: number;
  roundTime?: number;
  connected: boolean;
  choice?: string;
};
export const roundSeconds = (seconds: number) =>
  Math.max(5, Math.min(600, seconds || 30));
export type Phase = "lobby" | "question" | "review" | "results";
export type Snapshot = {
  title: string;
  capacity: number;
  phase: Phase;
  index: number;
  total: number;
  timeLeft: number;
  seconds: number;
  answeredCount: number;
  timeTaken: number;
  roundTime: number;
  choice?: string;
  question?: { text: string; options: QuizOption[] };
  solution?: { answer: string; explanation: string };
  players: {
    name: string;
    score: number;
    connected: boolean;
    answered: boolean;
    me: boolean;
    host: boolean;
  }[];
};

// Only the host owns the paper. Public snapshots never include reconnect keys.
export class Game {
  private paper: QuizCategory;
  readonly members = new Map<string, Member>();
  phase: Phase = "lobby";
  index = 0;
  deadline = 0;
  readonly capacity: number;
  constructor(paper: QuizCategory, name: string, capacity = LIMIT) {
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > LIMIT)
      throw new RangeError(`Choose between 2 and ${LIMIT} players.`);
    this.capacity = capacity;
    this.paper = paper;
    this.members.set(HOST, {
      name,
      score: 0,
      answeredCount: 0,
      timeTaken: 0,
      connected: true,
    });
  }

  join(key: string, name: string) {
    if (!key || key === HOST || !name.trim() || name.length > 24)
      return "Enter a nickname of up to 24 characters.";
    const previous = this.members.get(key);
    if (previous) {
      previous.connected = true;
      return;
    }
    if (this.phase !== "lobby") return "This game has already started.";
    if (this.members.size >= this.capacity)
      return `This group is full. All ${this.capacity} places are taken.`;
    if (
      [...this.members.values()].some(
        (m) => m.name.toLowerCase() === name.trim().toLowerCase(),
      )
    )
      return "That nickname is taken. Try another.";
    this.members.set(key, {
      name: name.trim(),
      score: 0,
      answeredCount: 0,
      timeTaken: 0,
      connected: true,
    });
  }

  leave(key: string) {
    const member = this.members.get(key);
    if (!member || key === HOST) return;
    if (this.phase === "lobby") this.members.delete(key);
    else member.connected = false;
  }

  private elapsed(now: number) {
    const seconds = roundSeconds(this.paper.timePerQuestion);
    return Math.max(
      0,
      seconds - Math.round(Math.max(0, this.deadline - now) / 1000),
    );
  }

  advance(now = Date.now()) {
    if (this.phase === "lobby" && this.members.size < 2) return;
    if (this.phase === "results") return;
    if (this.phase === "question") {
      const correct = this.paper.questions[this.index].correctAnswer;
      for (const m of this.members.values()) {
        if (m.choice === correct) m.score++;
        m.roundTime ??= this.elapsed(now);
        m.timeTaken += m.roundTime;
      }
      this.phase = "review";
      return;
    }
    if (this.phase === "review") {
      if (this.index + 1 === this.paper.questions.length) {
        this.phase = "results";
        return;
      }
      this.index++;
    }
    for (const m of this.members.values()) {
      delete m.choice;
      delete m.roundTime;
    }
    this.phase = "question";
    this.deadline = now + roundSeconds(this.paper.timePerQuestion) * 1000;
  }

  answer(key: string, index: number, value: string, now = Date.now()) {
    const member = this.members.get(key);
    if (
      !member?.connected ||
      member.choice ||
      this.phase !== "question" ||
      index !== this.index ||
      now >= this.deadline
    )
      return false;
    if (!this.paper.questions[index].options.some((o) => o.id === value))
      return false;
    member.choice = value;
    member.answeredCount++;
    member.roundTime = this.elapsed(now);
    if ([...this.members.values()].every((m) => !m.connected || m.choice))
      this.advance(now);
    return true;
  }

  snapshot(key: string, now = Date.now()): Snapshot {
    const q = this.paper.questions[this.index];
    const players = [...this.members]
      .map(([id, m]) => ({
        name: m.name,
        score: m.score,
        connected: m.connected,
        answered: !!m.choice,
        me: id === key,
        host: id === HOST,
      }))
      .sort((a, b) => b.score - a.score);
    const me = this.members.get(key);
    const snapshot: Snapshot = {
      seconds: roundSeconds(this.paper.timePerQuestion),
      answeredCount: me?.answeredCount ?? 0,
      timeTaken: me?.timeTaken ?? 0,
      roundTime: me?.roundTime ?? 0,
      title: this.paper.name,
      capacity: this.capacity,
      phase: this.phase,
      index: this.index,
      total: this.paper.questions.length,
      timeLeft:
        this.phase === "question" ? Math.max(0, this.deadline - now) : 0,
      players,
    };
    // BinaryPack encodes undefined as null. Omit absent fields on the wire.
    if (this.phase === "question" || this.phase === "review") {
      snapshot.question = {
        text: q.question,
        options: q.options.map(({ id, text }) => ({ id, text })),
      };
    }
    if (this.phase === "review")
      snapshot.solution = {
        answer: q.correctAnswer,
        explanation: q.explanation,
      };
    const choice = me?.choice;
    if (choice) snapshot.choice = choice;
    return snapshot;
  }
}

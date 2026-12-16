import type { QuizCategory, QuizQuestion } from "@/types/quiz";
export const endpoint =
  import.meta.env.VITE_CLASSROOM_API || (import.meta.env.DEV ? "/api" : "");
export const home = location.origin + import.meta.env.BASE_URL;
export const link = (type: string, key: string) =>
  home + "#" + type + "=" + encodeURIComponent(key);
export const secret = () => crypto.randomUUID().replace(/-/g, "");
export type Batch = {
  code: string;
  label: string;
  start: number;
  deadline: number | null;
  duration: number | null;
  locked: number;
  closed: number | null;
  release: number;
};
export type Answers = Record<string, string>;
export type Row = {
  id: string;
  batch: string;
  name: string;
  roll: string;
  number: number;
  rev: number;
  answers: Answers;
  done: boolean;
  score: number;
  late: Answers | null;
  decision: string | null;
  retry: number;
  expires: number | null;
};
export type Dashboard = {
  id: string;
  paper: QuizCategory;
  batches: Batch[];
  rows: Row[];
  practice: string | null;
};
export type Receipt = {
  name: string;
  batch: string;
  roll: string;
  review: string | null;
  total: number;
  score: number | null;
  questions: {
    question: string;
    selected?: string;
    correct?: string;
    explanation?: string;
  }[];
};
export type Ticket = {
  admin: string;
  id: string;
  name: string;
  recovery?: string;
};
export type Session = {
  paper: {
    name: string;
    questions: Pick<QuizQuestion, "id" | "options" | "question">[];
  };
  expires: number | null;
  code: string;
  resume: string;
  result: string;
  answers: Answers;
  marked: number[];
  index: number;
  rev: number;
  offset: number;
  submit: boolean;
};
export async function api<T = unknown>(
  action: string,
  token = "",
  code = "",
  data?: unknown,
): Promise<T> {
  if (!endpoint)
    throw Error(
      "This site is in practice mode. The classroom API has not been connected yet.",
    );
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, token, code, data }),
    signal: AbortSignal.timeout(14000),
  });
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw Error("Classroom service unavailable. Try again later.");
  const payload = await response.json();
  if (!response.ok) throw Error(payload.error || "Unable to save.");
  return payload;
}
export function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem("maq:" + key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function remember(key: string, value: unknown) {
  try {
    localStorage.setItem("maq:" + key, JSON.stringify(value));
  } catch {
    throw Error(
      "Browser storage unavailable. Keep this page open and copy your access details.",
    );
  }
}
export function register(ticket: Ticket) {
  const { id, name, admin } = ticket;
  remember("my", [
    { id, name, admin },
    ...saved<Ticket[]>("my", []).filter((x) => x.id !== id),
  ]);
}
export function storage(
  code: string,
  write?: Session | null,
): Promise<Session | undefined> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("makeaquiz-classroom", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("attempts");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        "attempts",
        write === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("attempts");
      const read = write === undefined ? store.get(code) : null;
      if (write === null) store.delete(code);
      else if (write) store.put(write, code);
      tx.oncomplete = () => {
        db.close();
        resolve(read?.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

import { it, expect, describe } from "vitest";
import { Game, HOST, normalizeCode, validCode, roomCode } from "@/group/game";
import { quizCategories } from "@/data/quizData";

const quiz = quizCategories[0];
const first = quiz.questions[0];
describe("student group quizzes", () => {
  it("makes short unambiguous codes and accepts pasted formatting", () => {
    const pin = roomCode();
    expect(validCode(pin)).toBe(true);
    expect(
      normalizeCode(pin.slice(0, 4).toLowerCase() + " - " + pin.slice(4)),
    ).toBe(pin);
    expect(validCode("A1")).toBe(false);
    expect(normalizeCode("https://example.test/#group=" + pin)).toBe(pin);
  });
  it("requires two distinct players and keeps identity tokens and solutions private", () => {
    const g = new Game(quiz, "Host");
    g.advance();
    expect(g.phase).toBe("lobby");
    expect(g.join("student-secret", "Student")).toBeUndefined();
    expect(g.join("other", " student ")).toBeTruthy();
    g.advance();
    expect(g.join("late", "Late")).toBeTruthy();
    const view = g.snapshot("student-secret");
    expect(JSON.stringify(view)).not.toContain("student-secret");
    expect(view.question).not.toHaveProperty("correctAnswer");
    expect(view.solution).toBeUndefined();
  });
  it("frees a lobby spot on leave and allows only 12 participants", () => {
    const g = new Game(quiz, "Host");
    for (let i = 1; i < 12; i++)
      expect(g.join("p" + i, "Player " + i)).toBeUndefined();
    expect(g.join("extra", "Guest")).toBeTruthy();
    g.leave("p1");
    expect(g.join("extra", "Guest")).toBeUndefined();
  });
  it("enforces the host's selected size including their own seat", () => {
    const g = new Game(quiz, "Host", 2);
    expect(g.snapshot(HOST).capacity).toBe(2);
    expect(g.join("p1", "One")).toBeUndefined();
    expect(g.snapshot("p1").capacity).toBe(2);
    expect(g.join("p2", "Two")).toMatch(/full/);
    expect(g.join("p1", "One")).toBeUndefined();
    g.leave("p1");
    expect(g.join("p2", "Two")).toBeUndefined();
  });
  it("rejects invalid capacities and lets the host start before filling up", () => {
    for (const count of [1, 13, 2.5, NaN])
      expect(() => new Game(quiz, "Host", count)).toThrow(RangeError);
    const g = new Game(quiz, "Host", 5);
    g.join("p1", "One");
    g.advance();
    expect(g.phase).toBe("question");
  });
  it("counts a first answer once and scores both players, including the host", () => {
    const g = new Game({ ...quiz, questions: [first] }, "Host");
    g.join("guest", "Guest");
    g.advance();
    expect(g.answer("guest", 0, first.correctAnswer)).toBe(true);
    expect(g.answer("guest", 0, first.correctAnswer)).toBe(false);
    expect(g.answer(HOST, 0, first.correctAnswer)).toBe(true);
    expect(g.snapshot("guest").solution?.answer).toBe(first.correctAnswer);
    g.advance();
    expect(g.phase).toBe("results");
    expect(g.snapshot("guest").players.map((p) => p.score)).toEqual([1, 1]);
  });
  it("resumes an existing guest, rejects stale rounds and applies host time", () => {
    const g = new Game(quiz, "Host");
    g.join("old", "Guest");
    g.advance(1000);
    g.answer("old", 0, first.correctAnswer, 1001);
    g.leave("old");
    expect(g.join("old", "New")).toBeUndefined();
    expect(g.snapshot("old").choice).toBe(first.correctAnswer);
    expect(g.answer(HOST, 0, first.correctAnswer, g.deadline + 1)).toBe(false);
    g.advance();
    g.advance();
    expect(g.answer("old", 0, first.correctAnswer)).toBe(false);
    expect(g.snapshot("old").players[0].score).toBe(1);
  });
});

import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { quizCategories } from "@/data/quizData";
import { pack, unpack } from "peerjs-js-binarypack";
import { connect } from "@/group/network";

const { peer } = vi.hoisted(() => ({ peer: { current: null as EventEmitter | null } }));
vi.mock("peerjs", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    default: class extends EventEmitter {
      constructor() {
        super();
        peer.current = this;
      }
      connect = vi.fn(() => Object.assign(new EventEmitter(), { open: true, send: vi.fn() }));
      destroy() {
        this.removeAllListeners();
      }
    },
  };
});

function join(name: string) {
  const channel = Object.assign(new EventEmitter(), {
    open: true,
    send: vi.fn(),
    close: vi.fn(),
  });
  peer.current!.emit("connection", channel);
  channel.emit("data", { type: "hello", name, key: crypto.randomUUID() });
  return channel;
}

afterEach(() => vi.useRealTimers());

it("releases a lobby seat on leave or prolonged disconnect, preserving brief reconnects", () => {
  vi.useFakeTimers();
  const state = vi.fn();
  const room = connect(
    { code: "ABCDEF23", name: "Host", identity: "host", quiz: quizCategories[0], capacity: 2 },
    { state, error: vi.fn(), status: vi.fn() },
  );
  peer.current!.emit("open");
  const guest = join("One");
  const extra = join("Two");
  expect(extra.send).toHaveBeenCalledWith(expect.objectContaining({ type: "rejected" }));
  guest.emit("iceStateChanged", "disconnected");
  vi.advanceTimersByTime(3000);
  guest.emit("iceStateChanged", "connected");
  vi.advanceTimersByTime(6000);
  expect(state.mock.lastCall![0].players).toHaveLength(2);
  guest.emit("iceStateChanged", "disconnected");
  vi.advanceTimersByTime(8000);
  expect(state.mock.lastCall![0].players).toHaveLength(1);
  const replacement = join("Two");
  expect(state.mock.lastCall![0].players[1].name).toBe("Two");
  replacement.emit("data", { type: "leave" });
  expect(state.mock.lastCall![0].players).toHaveLength(1);
  room.close();
});

it("ignores a second Next click while the previous button is fading out", () => {
  vi.useFakeTimers();
  const state = vi.fn();
  const room = connect(
    { code: "ABCDEF23", name: "Host", identity: "host", quiz: quizCategories[0] },
    { state, error: vi.fn(), status: vi.fn() },
  );
  peer.current!.emit("open");
  const guest = join("Guest");
  room.advance(state.mock.lastCall![0]);
  room.answer(0, "A");
  guest.emit("data", { type: "answer", index: 0, value: "B" });
  const review = state.mock.lastCall![0];
  expect(review.phase).toBe("review");
  room.advance(review);
  room.answer(1, "A");
  room.advance(review);
  expect(state.mock.lastCall![0]).toMatchObject({ phase: "question", index: 1 });
  guest.emit("data", { type: "answer", index: 1, value: "B" });
  expect(guest.send.mock.lastCall![0].view).toMatchObject({ phase: "review", choice: "B" });
  room.advance(review);
  expect(state.mock.lastCall![0]).toMatchObject({ phase: "review", index: 1 });
  room.close();
});

it("admits 49 guests, rejects guest 50 and scores a full room", () => {
  vi.useFakeTimers();
  const state = vi.fn();
  const question = { ...quizCategories[0].questions[0], question: "Q".repeat(12000) };
  const room = connect(
    {
      code: "ABCDEF23",
      name: "Host",
      identity: "host",
      quiz: { ...quizCategories[0], questions: [question] },
      capacity: 50,
    },
    { state, error: vi.fn(), status: vi.fn() },
  );
  peer.current!.emit("open");
  const guests = Array.from({ length: 49 }, (_, i) => join("Guest " + i));
  const extra = join("Extra");
  expect(extra.send).toHaveBeenCalledWith(expect.objectContaining({ type: "rejected" }));
  vi.advanceTimersByTime(200);
  expect(state.mock.lastCall![0].players).toHaveLength(50);
  room.advance(state.mock.lastCall![0]);
  const packet = guests[0].send.mock.lastCall![0];
  expect(JSON.stringify(packet).length).toBeGreaterThan(16300);
  expect(unpack(pack(packet) as ArrayBuffer)).toEqual(packet);
  room.answer(0, question.correctAnswer);
  for (const guest of guests) {
    guest.emit("data", { type: "answer", index: 0, value: question.correctAnswer });
  }
  room.advance(state.mock.lastCall![0]);
  for (const guest of guests) {
    const result = guest.send.mock.lastCall![0].view;
    expect(result.phase).toBe("results");
    expect(result.players.map((p: { score: number }) => p.score)).toEqual(Array(50).fill(1));
  }
  room.close();
});

it("requests chunk-capable binary transport for student connections", () => {
  const room = connect(
    { code: "ABCDEF23", name: "Student", identity: crypto.randomUUID() },
    { state: vi.fn(), error: vi.fn(), status: vi.fn() },
  );
  peer.current!.emit("open");
  expect((peer.current as unknown as { connect: ReturnType<typeof vi.fn> }).connect)
    .toHaveBeenCalledWith("makeaquiz-live-abcdef23", {reliable: true, serialization:"binary"});
  room.close();
});

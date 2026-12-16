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

it("retries a stalled host without keeping the old peer or creating a second room", () => {
  vi.useFakeTimers();
  const listener = { state: vi.fn(), error: vi.fn(), status: vi.fn() };
  const room = connect(
    { code: "ABCDEF23", name: "Host", quiz: quizCategories[0], identity: "host" },
    listener,
  );
  const stalled = peer.current!;
  vi.advanceTimersByTime(26000);
  expect(listener.error).not.toHaveBeenCalled();
  expect(peer.current).not.toBe(stalled);
  stalled.emit("open");
  peer.current!.emit("open");
  vi.advanceTimersByTime(90000);
  expect(listener.state).toHaveBeenCalledTimes(1);
  expect(listener.error).not.toHaveBeenCalled();
  room.close();
});

it("stops after two setup retries and reports a single error", () => {
  vi.useFakeTimers();
  const listener = { state: vi.fn(), error: vi.fn(), status: vi.fn() };
  const room = connect({ code: "ABCDEF23", name: "Guest", identity: crypto.randomUUID() }, listener);
  vi.advanceTimersByTime(180000);
  expect(listener.status).toHaveBeenCalledTimes(2);
  expect(listener.error).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  room.close();
});

it("cancels pending retries and never retries a rejected code", () => {
  vi.useFakeTimers();
  const settings = { code: "ABCDEF23", name: "Guest", identity: crypto.randomUUID() };
  const listener = { state: vi.fn(), error: vi.fn(), status: vi.fn() };
  const room = connect(settings, listener);
  const first = peer.current!;
  first.emit("error", {type: "network"});
  expect(listener.status).toHaveBeenCalledTimes(1);
  room.close();
  vi.advanceTimersByTime(5000);
  expect(peer.current).toBe(first);
  expect(listener.error).not.toHaveBeenCalled();
  const second = connect(settings, listener);
  peer.current!.emit("error", {type: "peer-unavailable"});
  expect(listener.error).toHaveBeenCalledWith(expect.stringMatching(/Room not found/));
  expect(vi.getTimerCount()).toBe(0);
  second.close();
});

it("gives WebRTC its own deadline after slow signalling and waits for the guest handshake", () => {
  vi.useFakeTimers();
  const listener = { state: vi.fn(), error: vi.fn(), status: vi.fn() };
  const room = connect({ code: "ABCDEF23", name: "Guest", identity: crypto.randomUUID() }, listener);
  const guest = peer.current as unknown as EventEmitter & { connect: ReturnType<typeof vi.fn> };
  vi.advanceTimersByTime(14000);
  guest.emit("open");
  vi.advanceTimersByTime(15000);
  const conn = guest.connect.mock.results[0].value;
  conn.emit("open");
  expect(listener.error).not.toHaveBeenCalled();
  expect(peer.current).toBe(guest);
  expect(conn.send).toHaveBeenCalledWith(expect.objectContaining({type:"hello"}));
  room.close();
});

it("does not drop a guest while a busy host is negotiating the data channel", () => {
  vi.useFakeTimers();
  const state = vi.fn();
  const room = connect(
    { code: "ABCDEF23", name: "Host", identity: "host", quiz: quizCategories[0] },
    { state, error: vi.fn(), status: vi.fn() },
  );
  peer.current!.emit("open");
  const guest = Object.assign(new EventEmitter(), { open: true, send: vi.fn(), close: vi.fn() });
  peer.current!.emit("connection", guest);
  vi.advanceTimersByTime(16000);
  expect(guest.close).not.toHaveBeenCalled();
  guest.emit("open");
  guest.emit("data", { type:"hello", key:crypto.randomUUID(), name:"Guest" });
  expect(state.mock.lastCall![0].players).toHaveLength(2);
  room.close();
});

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

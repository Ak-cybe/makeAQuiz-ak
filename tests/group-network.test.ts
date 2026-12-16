import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { quizCategories } from "@/data/quizData";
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

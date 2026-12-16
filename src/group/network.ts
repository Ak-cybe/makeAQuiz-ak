import Peer, { type DataConnection } from "peerjs";
import { z } from "zod";
import { Game, HOST, LIMIT, type Snapshot } from "./game";
import type { QuizCategory } from "@/types/quiz";

export type Settings = {
  code: string;
  name: string;
  quiz?: QuizCategory;
  identity: string;
  capacity?: number;
};
type Listener = {
  state: (view: Snapshot) => void;
  error: (text: string) => void;
  status: (text: string) => void;
};
const message = z.discriminatedUnion("type", [
  z.object({ type: z.literal("leave") }),
  z.object({
    type: z.literal("hello"),
    name: z.string().trim().min(1).max(24),
    key: z.string().uuid(),
  }),
  z.object({
    type: z.literal("answer"),
    index: z.number().int(),
    value: z.string().max(4),
  }),
]);
const view = z.object({
  title: z.string().max(500),
  capacity: z.number().int().min(2).max(LIMIT).default(LIMIT),
  phase: z.enum(["lobby", "question", "review", "results"]),
  index: z.number().int().nonnegative(),
  total: z.number().int().positive(),
  timeLeft: z.number().nonnegative(),
  seconds: z.number().int().min(5).max(600).default(30),
  answeredCount: z.number().int().nonnegative().default(0),
  timeTaken: z.number().int().nonnegative().default(0),
  roundTime: z.number().int().nonnegative().default(0),
  choice: z.string().optional(),
  question: z
    .object({
      text: z.string(),
      options: z
        .array(z.object({ id: z.string(), text: z.string() }))
        .min(2)
        .max(4),
    })
    .optional(),
  solution: z
    .object({ answer: z.string(), explanation: z.string() })
    .optional(),
  players: z
    .array(
      z.object({
        name: z.string().max(24),
        score: z.number().int().nonnegative(),
        connected: z.boolean(),
        answered: z.boolean(),
        me: z.boolean(),
        host: z.boolean(),
      }),
    )
    .max(LIMIT),
});

const CHANNEL_TIMEOUT = 30000;
const HELLO_TIMEOUT = 10000;
const RETRIES = 2;

// Only retry setup. Once a room is live, replacing the host would lose the game.
export function connect(settings: Settings, listener: Listener) {
  let retryTimer: number | undefined;
  let retries = 0;
  let closed = false;
  function retry(reason: string) {
    if (closed) return;
    if (retries >= RETRIES) {
      listener.error(reason);
      return;
    }
    retries++;
    listener.status(`Reconnecting… (${retries}/${RETRIES})`);
    // Stagger retries when a whole class is joining at once.
    retryTimer = window.setTimeout(() => {
      if (closed) return;
      try {
        session = openSession(settings, listener, retry, 30000);
      } catch {
        listener.error(reason);
      }
    }, retries * 1000 + Math.random() * 1000);
  }
  let session = openSession(settings, listener, retry, 18000);
  return {
    close() {
      closed = true;
      clearTimeout(retryTimer);
      session.close();
    },
    advance: (expected: Pick<Snapshot, "phase" | "index">) => session.advance(expected),
    answer: (index: number, value: string) => session.answer(index, value),
  };
}

// Signalling and WebRTC negotiation can each take several seconds.
function openSession(
  settings: Settings,
  listener: Listener,
  retry: (reason: string) => void,
  signalTimeout: number,
) {
  const { code, name, quiz, identity } = settings;
  const room = "makeaquiz-live-" + code.toLowerCase();
  const game = quiz ? new Game(quiz, name, settings.capacity) : null;
  const peer = new Peer(game ? room : "maq-" + crypto.randomUUID(), {
    secure: true,
  });
  const guests = new Map<string, DataConnection>();
  let host: DataConnection | undefined;
  let ended = false;
  let ready = false;
  let clock: number | undefined;
  let pending: number | undefined;
  let reconnectTimer: number | undefined;
  let reconnectDelay = 1000;
  let timeout = window.setTimeout(
    () => interrupted("Could not connect to the group service. Check your internet connection and try again."),
    signalTimeout,
  );
  function close() {
    if (ended) return;
    ended = true;
    if (host?.open) send(host, { type: "leave" });
    clearTimeout(timeout);
    clearTimeout(reconnectTimer);
    clearTimeout(clock);
    clearTimeout(pending);
    peer.destroy();
    guests.clear();
  }
  function fail(text: string) {
    if (ended) return;
    close();
    listener.error(text);
  }
  function interrupted(reason: string) {
    if (ended) return;
    if (ready) return fail(reason);
    close();
    retry(reason);
  }
  function send(conn: DataConnection, payload: unknown) {
    if (!conn.open) return;
    try {
      void Promise.resolve(conn.send(payload)).catch(() => conn.close());
    } catch {
      conn.close();
    }
  }
  function update(snapshot: Snapshot) {
    if (ended) return;
    ready = true;
    clearTimeout(timeout);
    listener.state(snapshot);
  }
  // Coalesce bursts of joins and answers on larger hosts. Round changes
  // still go out immediately, including a final answer that ends a round.
  function notifyPlayers() {
    if (!game || ended) return;
    if (
      guests.size < 12 ||
      (game.phase !== "lobby" && game.phase !== "question")
    ) {
      broadcast();
      return;
    }
    pending ??= window.setTimeout(broadcast, 200);
  }
  function broadcast() {
    clearTimeout(pending);
    pending = undefined;
    if (!game || ended) return;
    update(game.snapshot(HOST));
    for (const [id, c] of guests)
      send(c, { type: "state", view: game.snapshot(id) });
    clearTimeout(clock);
    if (game.phase === "question") {
      clock = window.setTimeout(
        () => {
          if (game.phase !== "question") return;
          if (Date.now() >= game.deadline) game.advance();
          broadcast();
        },
        Math.max(1, game.deadline - Date.now()),
      );
    }
  }
  peer.on("connection", (c) => {
    if (ended || !game || guests.size >= LIMIT) {
      c.close();
      return;
    }
    let member = "";
    let disconnectTimer: number | undefined;
    // PeerJS emits "connection" before ICE negotiation completes.
    let handshake = window.setTimeout(() => {
      if (!member) c.close();
    }, CHANNEL_TIMEOUT);
    c.on("open", () => {
      clearTimeout(handshake);
      if (!member) handshake = window.setTimeout(() => c.close(), HELLO_TIMEOUT);
    });
    c.on("data", (raw) => {
      if (ended) return;
      const data = message.safeParse(raw);
      if (!data.success) return;
      const m = data.data;
      if (m.type === "hello" && !member) {
        const problem = game.join(m.key, m.name);
        if (problem) {
          send(c, { type: "rejected", message: problem });
          return;
        }
        clearTimeout(handshake);
        member = m.key;
        const old = guests.get(member);
        guests.set(member, c);
        old?.close();
        notifyPlayers();
      } else if (m.type === "leave") {
        leave();
        c.close();
      } else if (m.type === "answer" && member && guests.get(member) === c) {
        if (game.answer(member, m.index, m.value)) notifyPlayers();
        else send(c, { type: "state", view: game.snapshot(member) });
      }
    });
    const leave = () => {
      clearTimeout(disconnectTimer);
      clearTimeout(handshake);
      if (guests.get(member) !== c) return;
      guests.delete(member);
      game.leave(member);
      notifyPlayers();
    };
    // Give a temporary loss of connectivity time to recover before freeing a seat.
    c.on("iceStateChanged", (state) => {
      clearTimeout(disconnectTimer);
      if (state === "disconnected") {
        disconnectTimer = window.setTimeout(() => {
          leave();
          c.close();
        }, 8000);
      } else if (state === "failed" || state === "closed") {
        leave();
      }
    });
    c.on("close", leave);
    c.on("error", leave);
  });
  peer.on("open", () => {
    if (ended) return;
    clearTimeout(reconnectTimer);
    reconnectDelay = 1000;
    listener.status("");
    if (game) {
      broadcast();
      return;
    }
    if (host) return;
    clearTimeout(timeout);
    timeout = window.setTimeout(
      () => interrupted("Could not reach the host. Keep the host tab open and try another network."),
      CHANNEL_TIMEOUT,
    );
    // BinaryPack splits large rosters and long questions into WebRTC-sized chunks.
    host = peer.connect(room, { reliable: true, serialization: "binary" });
    const connection = host;
    connection.on("open", () => {
      if (ended) return;
      clearTimeout(timeout);
      timeout = window.setTimeout(
        () => interrupted("The host did not respond. Check that the room is still open."),
        HELLO_TIMEOUT,
      );
      send(connection, { type: "hello", key: identity, name });
    });
    connection.on("data", (raw) => {
      if (!raw || typeof raw !== "object" || !("type" in raw)) return;
      if (
        raw.type === "rejected" &&
        "message" in raw &&
        typeof raw.message === "string"
      ) {
        fail(raw.message.slice(0, 150));
        return;
      }
      if (raw.type === "state" && "view" in raw) {
        const data = view.safeParse(raw.view);
        if (data.success) update(data.data as Snapshot);
        else
          fail(
            "The host is using an incompatible version. Refresh both browsers.",
          );
      }
    });
    connection.on("close", () =>
      interrupted("The host disconnected. Rejoin if the room is still open."),
    );
    connection.on("error", () =>
      interrupted("Could not reach the host. Check the code and your network."),
    );
  });
  peer.on("disconnected", () => {
    if (ended) return;
    if (!ready) return interrupted("Group service disconnected. Check your internet connection.");
    listener.status("Signalling disconnected. Trying to reconnect…");
    clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      if (!ended && !peer.destroyed && peer.disconnected) peer.reconnect();
    }, reconnectDelay);
    reconnectDelay = Math.min(15000, reconnectDelay * 2);
  });
  peer.on("error", (err) => {
    if (ended) return;
    if (err.type === "unavailable-id") {
      fail("Code unavailable. Create another group.");
      return;
    }
    if (err.type === "peer-unavailable") {
      fail(
        "Room not found. Check the code and ask the host to keep the group open.",
      );
      return;
    }
    if (!ready && ["network", "socket-error", "socket-closed", "server-error", "webrtc", "disconnected"].includes(err.type))
      return interrupted("Group connection failed. Allow WebRTC and check your internet connection.");
    if (!ready || peer.destroyed)
      fail(
        "Group connection failed. Allow WebRTC and check your internet connection.",
      );
    else
      listener.status("Connection interrupted. Existing players may continue.");
  });
  return {
    close,
    advance(expected: Pick<Snapshot, "phase" | "index">) {
      // An exiting Next button can still receive clicks during its animation.
      if (!game || ended || game.phase !== expected.phase || game.index !== expected.index)
        return;
      game.advance();
      broadcast();
    },
    answer(index: number, value: string) {
      if (game) {
        if (game.answer(HOST, index, value)) broadcast();
      } else if (host?.open) send(host, { type: "answer", index, value });
    },
  };
}

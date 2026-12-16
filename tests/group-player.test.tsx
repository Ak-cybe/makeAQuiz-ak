import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GroupQuiz } from "@/group/GroupQuiz";
import { Game, HOST, type Snapshot } from "@/group/game";
import { quizCategories } from "@/data/quizData";

const { connect, play } = vi.hoisted(() => ({ connect: vi.fn(), play: vi.fn() }));
vi.mock("@/group/network", () => ({ connect }));
vi.mock("@/hooks/useSoundEffects", () => ({ useSoundEffects: () => ({ play }) }));
vi.mock("@/components/effects/Confetti", () => ({ Confetti: () => null, StarConfetti: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  history.replaceState(null, "", "/");
});

async function openRoom(host: boolean) {
  vi.stubGlobal("scrollTo", vi.fn());
  const paper = { ...quizCategories[0], timePerQuestion: 45, questions: quizCategories[0].questions.slice(0, 2) };
  const game = new Game(paper, "Host", 5);
  game.join("guest", "Guest");
  const key = host ? HOST : "guest";
  let send: () => void;
  connect.mockImplementation((_settings, listener: {state: (s: Snapshot) => void}) => {
    send = () => listener.state(game.snapshot(key));
    send();
    return {
      close: vi.fn(),
      advance: () => { game.advance(); send(); },
      answer: (index: number, id: string) => { game.answer(key, index, id); send(); },
    };
  });
  if (!host) history.replaceState(null, "", "#group=ABCDEFGH");
  render(<GroupQuiz quizzes={[paper]} exit={vi.fn()} create={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nickname"), {target: {value: host ? "Host" : "Guest"}});
  fireEvent.click(screen.getByRole("button", {name: host ? "Create group" : "Join group"}));
  await screen.findByText("Players (2/5)");
  return {game, paper, refresh: () => act(() => send())};
}

it("uses the practice player and results, retaining synchronized host controls", async () => {
  const {game, paper, refresh} = await openRoom(true);
  fireEvent.click(screen.getByRole("button", {name: "Start quiz (2/5)"}));
  expect(screen.getByRole("timer")).toBeInTheDocument();
  expect(screen.getByText("0 answered")).toBeInTheDocument();
  const first = paper.questions[0];
  fireEvent.click(screen.getByRole("radio", {name: new RegExp("^Option " + first.correctAnswer + ":")}));
  expect(screen.getByText("1 answered")).toBeInTheDocument();
  expect(screen.getAllByRole("radio").every(b => b.hasAttribute("disabled"))).toBe(true);
  expect(screen.queryByText(first.explanation)).toBeNull();
  expect(screen.queryByRole("button", {name: "Next Question"})).toBeNull();
  game.answer("guest", 0, first.correctAnswer);
  refresh();
  expect(screen.getByText(first.explanation)).toBeInTheDocument();
  expect(play).toHaveBeenCalledWith("correct");
  fireEvent.click(screen.getByRole("button", {name:"Next Question"}));
  expect(screen.getByText("1 answered")).toBeInTheDocument();
  game.advance(game.deadline);
  refresh();
  fireEvent.click(screen.getByRole("button", {name:"See Results"}));
  expect(screen.getByText("Final leaderboard")).toBeInTheDocument();
  expect(screen.getByText("Question Review")).toBeInTheDocument();
  expect(screen.getByText("Performance Summary")).toBeInTheDocument();
  expect(screen.queryByText("Try Again")).toBeNull();
});

it("keeps the guest in sync without exposing early answers or navigation", async () => {
  const {game, paper, refresh} = await openRoom(false);
  game.advance();
  refresh();
  expect(screen.getByText("45s")).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("radio")[0]);
  expect(screen.queryByText(paper.questions[0].explanation)).toBeNull();
  game.advance();
  refresh();
  expect(screen.getByText("Waiting for the host to continue.")).toBeInTheDocument();
  expect(screen.getByText(paper.questions[0].explanation)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next Question" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
});

it("preserves each player's own progress and time after a reconnect", () => {
  const game = new Game({...quizCategories[0], timePerQuestion: 20}, "Host");
  game.join("guest", "Guest");
  game.advance(1000);
  game.answer("guest", 0, "A", 4000);
  game.advance(21000);
  game.advance(30000);
  game.leave("guest");
  game.join("guest", "Guest");
  expect(game.snapshot("guest", 31000)).toMatchObject({seconds:20, answeredCount:1, timeTaken:3, timeLeft:19000});
  expect(game.snapshot(HOST, 31000)).toMatchObject({answeredCount:0, timeTaken:20});
});

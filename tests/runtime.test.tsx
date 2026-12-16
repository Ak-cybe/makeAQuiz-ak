import {act, cleanup, fireEvent, render, renderHook, screen} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import {useSoundEffects} from "@/hooks/useSoundEffects";
import {useTimer} from "@/hooks/useTimer";
import {CSVQuizUpload} from "@/components/quiz/CSVQuizUpload";
import * as csv from "@/lib/csvParser";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("continues a quiz when browser audio is unavailable", () => {
  vi.stubGlobal("AudioContext", undefined);
  vi.stubGlobal("webkitAudioContext", undefined);
  const {result} = renderHook(useSoundEffects);
  expect(() => result.current.play("correct")).not.toThrow();
});

it("uses elapsed practice time when a browser throttles callbacks", () => {
  vi.useFakeTimers();
  const timeUp = vi.fn();
  renderHook(() => useTimer({ initialTime: 10, isActive: true, onTimeUp: timeUp }));
  vi.setSystemTime(Date.now()+15000);
  act(() => vi.advanceTimersByTime(1000));
  expect(timeUp).toHaveBeenCalledTimes(1);
});

it("ignores an obsolete file read after the teacher replaces the CSV", async () => {
  let resolveFirst!: (text: string) => void;
  const first = new Promise<string>((resolve) => { resolveFirst = resolve; });
  vi.spyOn(csv, "readFileAsText").mockReturnValueOnce(first);
  const loaded = vi.fn();
  render(<CSVQuizUpload onQuestionsLoaded={loaded} />);
  const input = screen.getByLabelText("Upload CSV file");
  const upload = (name: string) => fireEvent.change(input,{target:{files:[new File([""], name)]}});
  upload("previous.csv");
  upload("invalid.txt");
  await act(async () => {resolveFirst(csv.generateCSVTemplate()); await first;});
  expect(loaded).toHaveBeenLastCalledWith([]);
});

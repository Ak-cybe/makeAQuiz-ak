import { describe, expect, it } from "vitest";
import { generateCSVTemplate, parseCSVContent } from "@/lib/csvParser";
import { renderHook, act } from "@testing-library/react";
import { useQuizProgress } from "@/hooks/useQuizProgress";
describe("practice", () => {
  it("parses the downloadable CSV and identifies bad rows", () => {
    const sample = generateCSVTemplate();
    const result = parseCSVContent(sample + "\nBad,Row");
    expect(result.questions).toHaveLength(3);
    expect(result.errors[0]).toContain("Row 5");
  });
  it("keeps the best completed score across retakes", () => {
    const { result } = renderHook(useQuizProgress);
    for (const score of [4, 2])
      act(() =>
        result.current.saveAttempt({
          score,
          answers: [],
          totalQuestions: 5,
          categoryId: "test",
          timeTaken: 10,
          date: new Date().toISOString(),
        }),
      );
    expect(result.current.getBestScore("test")).toBe(80);
    expect(result.current.getAttemptsForCategory("test")).toHaveLength(2);
  });
});

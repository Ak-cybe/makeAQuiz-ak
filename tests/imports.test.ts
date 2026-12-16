import { expect, it } from "vitest";
import { parseCSVContent, generateCSVTemplate } from "@/lib/csvParser";

it("accepts two choices, quoted newlines and escaped quotes", () => {
  const csv = 'Question,A,B,Answer\r\n"Is ""x""\nvalid?",Yes,No,B';
  const result = parseCSVContent(csv);
  expect(result.errors).toEqual([]);
  expect(result.questions[0].question).toBe('Is "x"\nvalid?');
  expect(result.questions[0].options).toHaveLength(2);
  expect(parseCSVContent(generateCSVTemplate()).questions).toHaveLength(3);
});

it("rejects answer keys pointing at blank options", () => {
  const result = parseCSVContent("Question,A,B,C,D,Answer\nValid?,Yes,No,,,D");
  expect(result.questions).toHaveLength(0);
  expect(result.errors).toHaveLength(1);
});

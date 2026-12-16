import { z } from "zod";
import type { QuizCategory } from "@/types/quiz";

// Practice-only links contain the entire answer key. Never use these for an exam.
const question = z.object({
  question: z.string().min(1).max(3000),
  options: z.array(z.object({
    id: z.enum(["A","B","C","D"]),
    text: z.string().min(1).max(1500),
  })).min(2).max(4),
  correctAnswer: z.string().length(1),
  explanation: z.string().max(5000),
}).refine(q=>new Set(q.options.map(o=>o.id)).size===q.options.length &&
  q.options.some(o=>o.id===q.correctAnswer));

const practice = z.object({
  name: z.string().min(1).max(120),
  timePerQuestion: z.number().int().min(1).max(3600),
  questions: z.array(question).min(1).max(200),
});
const maxBytes = 180000;
const maxLength = 12000;

export async function encodePractice(quiz: QuizCategory) {
  if (typeof CompressionStream === "undefined") throw Error("Use a recent browser to share practice links.");
  const data = practice.safeParse(quiz);
  if (!data.success) throw Error("Check the quiz name, options, correct answers and timer first.");
  const source = new Blob([JSON.stringify(data.data)]);
  const overflow = "Quiz too large for a practice link. Split it into smaller quizzes.";
  if (source.size > maxBytes) throw Error(overflow);
  const stream = source.stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bytes.length > maxLength * 0.75) throw Error(overflow);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}

export async function decodePractice(value:string):Promise<QuizCategory> {
  if (!/^[\w-]+$/.test(value) || value.length>maxLength) throw Error("Invalid link");
  const bytes = Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size>maxBytes) { await reader.cancel(); throw Error("Invalid link"); }
    chunks.push(new Uint8Array(part.value));
  }
  const json=await new Blob(chunks).text();
  const data=practice.parse(JSON.parse(json));
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(json));
  const id="link-"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  return { ...data,id,description:"Shared practice",icon:"BookOpen",color:"from-indigo-500 to-purple-400",
    questions:data.questions.map((q,i)=>({...q,id:i+1})) } as QuizCategory;
}

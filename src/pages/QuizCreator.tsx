import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Save, BookOpen, FileText, AlertCircle, CheckCircle2, Bot, Sparkles, ExternalLink, FileSpreadsheet } from "lucide-react";
import { QuizCategory, QuizQuestion } from "@/types/quiz";
import { toast } from "@/hooks/use-toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { CSVQuizUpload } from "@/components/quiz/CSVQuizUpload";

interface QuizCreatorProps {
  onSaveQuiz: (category: QuizCategory) => void;
  onClose: () => void;
}

export function QuizCreator({ onSaveQuiz, onClose }: QuizCreatorProps) {
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [timePerQuestion, setTimePerQuestion] = useState(30);
  const [bulkInput, setBulkInput] = useState("");
  const [parsedQuestions, setParsedQuestions] = useState<QuizQuestion[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("paste");
  const [csvQuestions, setCsvQuestions] = useState<QuizQuestion[]>([]);

  const parseQuestions = (text: string): QuizQuestion[] => {
    const questions: QuizQuestion[] = [];

    // Split by question patterns - handles multiple formats
    // Format 1: Q1. or Q1: or Q1) or 1. or 1: or 1)
    // Format 2: Question 1: or Question 1.
    const questionBlocks = text.split(/\n(?=\s*(?:Q?\d+[.:)]\s*|Question\s*\d+[.:\s]))/gi).filter(block => block.trim());

    for (let i = 0; i < questionBlocks.length; i++) {
      const block = questionBlocks[i].trim();
      if (!block) continue;

      try {
        // Extract question text (first line after number)
        const lines = block.split('\n').map(l => l.trim()).filter(l => l);
        if (lines.length < 2) continue;

        // Get question text - remove leading number/Q prefix
        const questionText = lines[0].replace(/^(?:Q?\d+[.:)]\s*|Question\s*\d+[.:\s])/i, '').trim();

        // Find options - look for A), A., A:, (A), a), etc.
        const options: { id: string; text: string }[] = [];
        let correctAnswer = "";
        let explanation = "";

        for (let j = 1; j < lines.length; j++) {
          const line = lines[j];

          // Check for option pattern: A) B) C) D) or A. B. C. D. or (A) (B) etc.
          const optionMatch = line.match(/^[([]?([A-Da-d])[)\].:]\s*(.+)/);
          if (optionMatch) {
            const optionId = optionMatch[1].toUpperCase();
            let optionText = optionMatch[2].trim();

            // Check if this option is marked as correct (has ✓, *, correct, √, or (correct))
            const isCorrect = /(?:[✓✔√*]|[([]correct[)\]])$/i.test(optionText);
            if (isCorrect) {
              correctAnswer = optionId;
              // Remove the correct marker from text
              optionText = optionText.replace(/(?:[✓✔√*]|[([]correct[)\]])$/i, '').trim();
            }

            options.push({ id: optionId, text: optionText });
            continue;
          }

          // Check for answer line: Answer: B, Correct: B, Ans: B, **Ans: C**, etc.
          const answerMatch = line.match(/^[*\s]*(?:Answer|Correct|Ans|Correct Answer|सही उत्तर|उत्तर)[\s:-]+([A-Da-d])[*\s]*/i);
          if (answerMatch) {
            correctAnswer = answerMatch[1].toUpperCase();
            continue;
          }

          // Pasted quizzes often decorate the label with a bulb or Markdown.
          const label = line.replace(/^💡\uFE0F?\s*/, "").replace(/^\*\*([^*]+)\*\*/, "$1");
          const explanationMatch = label.match(/^(?:Explanation|Explain|Reason|Why|व्याख्या)[\s:=–-]+(.*)$/i);
          if (explanationMatch) {
            explanation = explanationMatch[1].trim();
            // Collect remaining lines as part of explanation
            for (let k = j + 1; k < lines.length; k++) {
              if (!lines[k].match(/^[([]?[A-Da-d][)\].:]/)) {
                explanation += (explanation ? " " : "") + lines[k];
              }
            }
            break;
          }
        }

        // Validate we have enough data
        const ids = new Set(options.map((option) => option.id));
        if (questionText && options.length >= 2 && ids.size === options.length &&
            ids.has(correctAnswer) && options.every((option) => option.text)) {
          questions.push({
            id: questions.length + 1,
            question: questionText,
            options,
            correctAnswer,
            explanation: explanation || "No explanation provided.",
          });
        }
      } catch (e) {
        if (import.meta.env.DEV) console.error("Unable to parse a question", e);
      }
    }

    // Deduplicate by question text (case-insensitive)
    const seenTexts = new Set<string>();
    const uniqueQuestions: QuizQuestion[] = [];
    for (const questionItem of questions) {
      const normalizedText = questionItem.question.trim().toLowerCase();
      if (!seenTexts.has(normalizedText)) {
        seenTexts.add(normalizedText);
        uniqueQuestions.push({ ...questionItem, id: uniqueQuestions.length + 1 });
      }
    }

    return uniqueQuestions;
  };

  const handleBulkInputChange = (text: string) => {
    setBulkInput(text);

    if (text.trim().length > 20) {
      const parsed = parseQuestions(text);
      setParsedQuestions(parsed);

      if (parsed.length === 0 && text.trim().length > 50) {
        setParseError("Could not parse any questions. Please check the format.");
      } else {
        setParseError(null);
      }
    } else {
      setParsedQuestions([]);
      setParseError(null);
    }
  };

  // Determine which questions to save — based on active tab
  const activeQuestions = activeTab === "csv" ? csvQuestions : parsedQuestions;
  const activeQuestionCount = activeQuestions.length;

  const validTime = Number.isInteger(timePerQuestion) && timePerQuestion >= 10 && timePerQuestion <= 120;
  const handleSave = () => {
    if (!validTime) return;
    // Validation
    if (!categoryName.trim()) {
      toast({
        title: "Error",
        description: "Please enter a quiz name",
        variant: "destructive",
      });
      return;
    }

    if (activeQuestionCount === 0) {
      toast({
        title: "Error",
        description: "No questions found. Please upload a CSV or paste questions.",
        variant: "destructive",
      });
      return;
    }

    const newCategory: QuizCategory = {
      id: `custom-${Date.now()}`,
      name: categoryName.trim(),
      description: categoryDescription.trim() || `Custom quiz with ${activeQuestionCount} questions`,
      icon: "BookOpen",
      color: "from-indigo-500 to-purple-400",
      timePerQuestion,
      questions: activeQuestions,
    };

    onSaveQuiz(newCategory);
    toast({
      title: "Quiz Created! 🎉",
      description: `"${categoryName}" with ${activeQuestionCount} questions has been added.`,
    });
  };

  const handleCSVQuestionsLoaded = (questions: QuizQuestion[]) => {
    setCsvQuestions(questions);
  };

  const exampleFormat = `Q1. What is the capital of India?
A. Mumbai
B. New Delhi
C. Kolkata
D. Chennai
Answer: B
Explanation: New Delhi is the seat of India's central government.

2. Which planet is known as the Red Planet?
A) Mars ✓
B) Venus
C) Jupiter
D) Saturn
Explanation: Iron oxide in the soil gives Mars its reddish color.

Q3. What is 2 + 2?
A. 2
B. 3
C. 4 (correct)
D. 6
Explanation: Two pairs make four items.`;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Scrollable Content */}
      <div className="flex-1 pb-24">
        <div className="max-w-4xl mx-auto px-4 py-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-gradient-to-br from-primary to-primary/60">
                <BookOpen className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-foreground">Create New Quiz</h1>
                <p className="text-muted-foreground">Paste questions or upload a CSV file</p>
              </div>
            </div>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </div>

          {/* AI Helper Section */}
          <Card className="mb-6 border-violet-500/30 bg-gradient-to-r from-violet-500/5 via-fuchsia-500/5 to-purple-500/5">
            <CardContent className="p-5">
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-lg">
                  <Bot className="h-6 w-6 text-white" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <h3 className="font-bold text-foreground">AI-Powered Quiz Creation</h3>
                    <Badge variant="secondary" className="bg-violet-500/20 text-violet-600 dark:text-violet-400 border-violet-500/30">
                      <Sparkles className="h-3 w-3 mr-1" />
                      Pro Tip
                    </Badge>
                  </div>
                  <p className="text-muted-foreground text-sm mb-3">
                    Copy the prompt below, replace [topic] and [count], then paste the AI’s response into the quiz editor.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="https://chat.openai.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium hover:bg-emerald-500/20 transition-colors border border-emerald-500/20"
                    >
                      ChatGPT <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://gemini.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-500/20 transition-colors border border-blue-500/20"
                    >
                      Gemini <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://claude.ai"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-medium hover:bg-orange-500/20 transition-colors border border-orange-500/20"
                    >
                      Claude <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://perplexity.ai"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 text-xs font-medium hover:bg-cyan-500/20 transition-colors border border-cyan-500/20"
                    >
                      Perplexity <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="text-muted-foreground text-xs mt-3 italic">
                    💡 Write [count] unique multiple-choice questions on [topic]. Return only plain text.
                    Number the questions Q1., Q2., and so on. Keep each question on one line. Put four options on separate lines
                    labeled A., B., C., and D. Give exactly one correct answer per question.
                    On the next line, write “Answer:” followed by the correct letter only.
                    Then write “Explanation:” followed by one sentence explaining why the answer is correct.
                    Leave a blank line between questions. Omit headings, tables, Markdown and any separate answer key.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Quiz Details */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg">Quiz Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="categoryName">Quiz Name *</Label>
                  <Input
                    id="categoryName"
                    placeholder="e.g., Science Quiz, GK Questions"
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="timePerQuestion">Time per Question (seconds)</Label>
                  <Input
                    id="timePerQuestion"
                    type="number"
                    min={10}
                    aria-invalid={!validTime}
                    max={120}
                    value={timePerQuestion}
                    onChange={(e) => setTimePerQuestion(Number(e.target.value))}
                  />
                  {!validTime && <p role="alert" className="text-sm text-destructive">Use a whole number from 10 to 120 seconds.</p>}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="categoryDescription">Description (optional)</Label>
                <Input
                  id="categoryDescription"
                  placeholder="Brief description of this quiz"
                  value={categoryDescription}
                  onChange={(e) => setCategoryDescription(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Tabbed Input: Paste Text / CSV Upload */}
          <Card className="mb-6">
            <CardContent className="p-0">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <div className="border-b border-border px-4 pt-4">
                  <TabsList className="w-full grid grid-cols-2 h-12 bg-muted/50">
                    <TabsTrigger
                      value="paste"
                      className="flex items-center gap-2 text-sm font-semibold data-[state=active]:bg-background data-[state=active]:shadow-sm"
                    >
                      <FileText className="h-4 w-4" />
                      Paste Text
                      {parsedQuestions.length > 0 && (
                        <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-[10px]">
                          {parsedQuestions.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                    <TabsTrigger
                      value="csv"
                      className="flex items-center gap-2 text-sm font-semibold data-[state=active]:bg-background data-[state=active]:shadow-sm"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      CSV Upload
                      {csvQuestions.length > 0 && (
                        <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-[10px] bg-emerald-500/20 text-emerald-600">
                          {csvQuestions.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* Paste Text Tab */}
                <TabsContent value="paste" className="p-6 mt-0">
                  <div className="space-y-4">
                    <Alert>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription id="format-instructions">
                        <strong>Supported formats</strong>
                        <p>Start each question with <strong>Q1.</strong> or <strong>1.</strong> and keep the question on one line. Put 2–4 options on separate lines using A. through D. or A) through D).</p>
                        <p>Mark one correct answer. Write <strong>Answer: B</strong> on its own line after the options, or add <strong>✓</strong> or <strong>(correct)</strong> at the end of the correct option.</p>
                        <p>For an optional explanation, start a new line with <strong>Explanation:</strong> or <strong>💡 Explanation:</strong> after the answer. Leave a blank line before the next question.</p>
                      </AlertDescription>
                    </Alert>

                    <div className="space-y-2">
                      <Label htmlFor="bulk-questions">Paste Your Questions</Label>
                      <Textarea
                        id="bulk-questions"
                        placeholder={exampleFormat}
                        value={bulkInput}
                        onChange={(e) => handleBulkInputChange(e.target.value)}
                        rows={15}
                        className="font-mono text-sm"
                        aria-label="Paste quiz questions in supported format"
                        aria-describedby="format-instructions parse-status"
                      />
                    </div>

                    {/* Parse Status */}
                    {parsedQuestions.length > 0 && (
                      <Alert className="border-success/50 bg-success/10" id="parse-status">
                        <CheckCircle2 className="h-4 w-4 text-success" />
                        <AlertDescription className="text-success">
                          <strong>{parsedQuestions.length} questions</strong> parsed successfully!
                        </AlertDescription>
                      </Alert>
                    )}

                    {parseError && (
                      <Alert variant="destructive" id="parse-status">
                        <AlertCircle className="h-4 w-4" />
                        <AlertDescription>{parseError}</AlertDescription>
                      </Alert>
                    )}

                    {/* Preview of parsed questions */}
                    {parsedQuestions.length > 0 && (
                      <div className="mt-4 p-4 bg-muted/50 rounded-lg max-h-60 overflow-y-auto">
                        <h4 className="font-semibold mb-3 text-foreground">Preview:</h4>
                        <div className="space-y-3">
                          {parsedQuestions.slice(0, 5).map((q, idx) => (
                            <div key={idx} className="text-sm border-b border-border/50 pb-2">
                              <p className="font-medium text-foreground">
                                {idx + 1}. {q.question}
                              </p>
                              <p className="text-muted-foreground">
                                Options: {q.options.map(o => o.id).join(", ")} |
                                Correct: <span className="text-success font-medium">{q.correctAnswer}</span>
                              </p>
                            </div>
                          ))}
                          {parsedQuestions.length > 5 && (
                            <p className="text-muted-foreground text-sm">
                              ... and {parsedQuestions.length - 5} more questions
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* CSV Upload Tab */}
                <TabsContent value="csv" className="p-6 mt-0">
                  <CSVQuizUpload onQuestionsLoaded={handleCSVQuestionsLoaded} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          {/* Example Format (only for paste tab) */}
          {activeTab === "paste" && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-lg">Example Format</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="bg-muted p-4 rounded-lg text-sm overflow-x-auto whitespace-pre-wrap font-mono">
                  {exampleFormat}
                </pre>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Sticky Save Button - Always visible at bottom */}
      <div className="sticky bottom-0 z-50 bg-background/95 backdrop-blur-md border-t border-border shadow-[0_-4px_20px_rgba(0,0,0,0.1)]">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            {activeQuestionCount > 0 && (
              <div className="hidden sm:flex items-center gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-muted-foreground">
                  <strong className="text-foreground">{activeQuestionCount}</strong> questions ready
                </span>
              </div>
            )}
            <Button
              onClick={handleSave}
              size="lg"
              className="flex-1 gradient-primary text-white border-0 h-12 text-base font-bold shadow-lg hover:shadow-xl transition-shadow"
              disabled={activeQuestionCount === 0 || !validTime}
              id="save-quiz-button"
            >
              <Save className="h-5 w-5 mr-2" />
              {activeQuestionCount === 0
                ? "Add Questions to Save"
                : `Save Quiz (${activeQuestionCount} Questions)`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QuizCategory, QuizQuestion, UserAnswer } from "@/types/quiz";
import { useTimer } from "@/hooks/useTimer";
import { useSoundEffects } from "@/hooks/useSoundEffects";
import { QuestionCard } from "@/components/quiz/QuestionCard";
import { ProgressBar } from "@/components/quiz/ProgressBar";
import { TimerDisplay } from "@/components/quiz/TimerDisplay";
import { PauseModal } from "@/components/quiz/PauseModal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, X, Pause, Brain, Sparkles } from "lucide-react";

interface QuizPlayerProps {
  category: QuizCategory;
  onComplete: (answers: UserAnswer[], totalTime: number) => void;
  onQuit: () => void;
}

export function QuizPlayer({ category, onComplete, onQuit }: QuizPlayerProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [userAnswers, setUserAnswers] = useState<UserAnswer[]>([]);
  const [questionStartTime, setQuestionStartTime] = useState(Date.now());
  const [totalTimeTaken, setTotalTimeTaken] = useState(0);

  const { play } = useSoundEffects();

  const currentQuestion = category.questions[currentQuestionIndex];
  const isLastQuestion = currentQuestionIndex === category.questions.length - 1;

  const handleTimeUp = useCallback(() => {
    if (!isAnswered) {
      // Auto-submit with no answer when time runs out
      const timeTaken = category.timePerQuestion;
      const answer: UserAnswer = {
        questionId: currentQuestion.id,
        selectedAnswer: null,
        isCorrect: false,
        timeTaken,
      };

      setUserAnswers((prev) => [...prev, answer]);
      setTotalTimeTaken((prev) => prev + timeTaken);
      setIsAnswered(true);
    }
  }, [isAnswered, currentQuestion, category.timePerQuestion]);

  const { timeRemaining, percentage, isWarning, isCritical, resetTimer } = useTimer({
    initialTime: category.timePerQuestion,
    onTimeUp: handleTimeUp,
    isActive: !isAnswered && !isPaused,
  });

  const pauseStart = useRef(0);
  const handlePause = () => {
    if (!isAnswered) {
      pauseStart.current = Date.now();
      setIsPaused(true);
    }
  };

  const handleResume = () => {
    setQuestionStartTime(questionStartTime + Date.now() - pauseStart.current);
    setIsPaused(false);
  };

  const handleSelectAnswer = (optionId: string) => {
    if (isAnswered || isPaused) return;
    if (Date.now() - questionStartTime >= category.timePerQuestion * 1000) {
      handleTimeUp();
      return;
    }

    const timeTaken = Math.round((Date.now() - questionStartTime) / 1000);
    const isCorrect = optionId === currentQuestion.correctAnswer;

    // Play sound effect based on answer correctness
    play(isCorrect ? "correct" : "incorrect");

    const answer: UserAnswer = {
      questionId: currentQuestion.id,
      selectedAnswer: optionId,
      isCorrect,
      timeTaken,
    };

    setSelectedAnswer(optionId);
    setUserAnswers((prev) => [...prev, answer]);
    setTotalTimeTaken((prev) => prev + timeTaken);
    setIsAnswered(true);
  };

  const handleNext = () => {
    if (isLastQuestion) {
      // Quiz complete
      onComplete(userAnswers, totalTimeTaken);
    } else {
      // Move to next question
      setCurrentQuestionIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setIsAnswered(false);
      setQuestionStartTime(Date.now());
      resetTimer(category.timePerQuestion);
    }
  };

  return (
    <QuizPlayerView
      title={category.name}
      total={category.questions.length}
      seconds={category.timePerQuestion}
      currentQuestionIndex={currentQuestionIndex}
      currentQuestion={currentQuestion}
      answered={userAnswers.filter(a => a.selectedAnswer !== null).length}
      selectedAnswer={selectedAnswer}
      isAnswered={isAnswered}
      timer={{ timeRemaining, percentage, isWarning, isCritical }}
      handlePause={handlePause}
      handleSelectAnswer={handleSelectAnswer}
      handleNext={handleNext}
      onQuit={onQuit}
    >
      {/* Pause Modal */}
      <AnimatePresence>
        {isPaused && (
          <PauseModal
            onResume={handleResume}
            onQuit={onQuit}
            currentQuestion={currentQuestionIndex + 1}
            totalQuestions={category.questions.length}
          />
        )}
      </AnimatePresence>
    </QuizPlayerView>
  );
}

interface QuizPlayerViewProps {
  title: string;
  total: number;
  seconds: number;
  currentQuestionIndex: number;
  currentQuestion: QuizQuestion;
  answered: number;
  selectedAnswer: string | null;
  isAnswered: boolean;
  timer: React.ComponentProps<typeof TimerDisplay>;
  handleSelectAnswer: (id: string) => void;
  handlePause?: () => void;
  handleNext?: () => void;
  onQuit: () => void;
  locked?: boolean;
  hint?: React.ReactNode;
  quitLabel?: string;
  headerAction?: React.ReactNode;
  children?: React.ReactNode;
}

// The practice timer and the group host drive the same player independently.
export function QuizPlayerView({
  title, total, seconds, currentQuestionIndex, currentQuestion, answered,
  selectedAnswer, isAnswered, timer, handleSelectAnswer, handlePause, handleNext,
  onQuit, locked, hint, quitLabel = "Quit", headerAction, children,
}: QuizPlayerViewProps) {
  const isLastQuestion = currentQuestionIndex === total - 1;
  return (
    <div className="min-h-screen bg-background">
      {/* Enhanced Header */}
      <motion.header
        className="sticky top-0 z-10 bg-background/80 backdrop-blur-xl border-b shadow-sm"
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4 }}
      >
        <div className="max-w-3xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            {/* Quiz Title with Icon */}
            <motion.div
              className={headerAction ? "flex min-w-0 items-center gap-3" : "flex items-center gap-3"}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
            >
              <div className="p-2 rounded-xl gradient-primary">
                <Brain className="h-5 w-5 text-white" />
              </div>
              <div className={headerAction ? "min-w-0" : undefined}>
                <h1 className="text-lg font-bold text-foreground truncate">
                  {title}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {total} questions • {seconds}s each
                </p>
              </div>
            </motion.div>

            {/* Action Buttons */}
            <motion.div
              className="flex items-center gap-2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
            >
              {headerAction}
              {handlePause && !isAnswered && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePause}
                  className="text-muted-foreground hover:text-primary hover:border-primary/50 transition-all"
                >
                  <Pause className="h-4 w-4 mr-1" />
                  Pause
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={onQuit}
                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              >
                <X className="h-4 w-4 mr-1" />
                {quitLabel}
              </Button>
            </motion.div>
          </div>
          <ProgressBar answered={answered}
            current={currentQuestionIndex + 1}
            total={total}
          />
        </div>
      </motion.header>

      {/* Main content with animations */}
      <main className="max-w-3xl mx-auto px-4 py-8">
        {/* Timer Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <Card className="mb-6 overflow-hidden border-2 border-primary/20">
            <CardContent className="py-5">
              <TimerDisplay {...timer} />
            </CardContent>
          </Card>
        </motion.div>

        {/* Question Card with key for re-animation */}
        <motion.div
          key={currentQuestionIndex}
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -50 }}
          transition={{ duration: 0.4 }}
        >
          <Card className="mb-6 shadow-xl border-0 overflow-hidden">
            {/* Gradient top line */}
            <div className="h-1 gradient-hero" />
            <CardContent className="py-6 px-6">
              <QuestionCard
                question={currentQuestion}
                questionNumber={currentQuestionIndex + 1}
                totalQuestions={total}
                selectedAnswer={selectedAnswer}
                isAnswered={isAnswered}
                locked={locked}
                hint={hint}
                onSelectAnswer={handleSelectAnswer}
              />
            </CardContent>
          </Card>
        </motion.div>

        {/* Next button with animation */}
        <AnimatePresence>
          {isAnswered && handleNext && (
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 300 }}
            >
              <Button
                onClick={handleNext}
                size="lg"
                className="w-full gradient-primary text-white border-0 h-14 text-lg font-bold shadow-lg hover:shadow-xl transition-all group"
              >
                {isLastQuestion ? (
                  <>
                    <Sparkles className="h-5 w-5 mr-2 group-hover:rotate-12 transition-transform" />
                    See Results
                  </>
                ) : (
                  <>
                    Next Question
                    <ArrowRight className="h-5 w-5 ml-2 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      {children}
    </div>
  );
}

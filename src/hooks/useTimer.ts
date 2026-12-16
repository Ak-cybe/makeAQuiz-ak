import { useState, useEffect, useCallback, useRef } from "react";

interface UseTimerProps {
  initialTime: number;
  onTimeUp: () => void;
  isActive: boolean;
}

export function useTimer({ initialTime, onTimeUp, isActive }: UseTimerProps) {
  const [timeRemaining, setTimeRemaining] = useState(initialTime);
  const onTimeUpRef = useRef(onTimeUp);

  // Keep the callback ref up-to-date without restarting the timer
  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  const remainingMs = useRef(initialTime * 1000);
  const lastTick = useRef(0);
  const resetTimer = useCallback((newTime?: number) => {
    const seconds = newTime ?? initialTime;
    remainingMs.current = seconds * 1000;
    lastTick.current = Date.now();
    setTimeRemaining(seconds);
  }, [initialTime]);

  useEffect(() => { resetTimer(); }, [resetTimer]);

  // Subtract elapsed time, including delayed background ticks. Pause keeps
  // the fractional second so repeated pauses cannot extend the countdown.
  useEffect(() => {
    if (!isActive) return;
    lastTick.current = Date.now();
    function updateClock() {
      const now = Date.now();
      const elapsed = Math.max(0, now - lastTick.current);
      remainingMs.current = Math.max(0, remainingMs.current - elapsed);
      lastTick.current = now;
    }
    const interval = setInterval(() => {
      updateClock();
      setTimeRemaining(Math.ceil(remainingMs.current / 1000));
    }, 200);
    return () => {
      clearInterval(interval);
      updateClock();
    };
  }, [isActive]);

  useEffect(() => {
    if (isActive && timeRemaining === 0) onTimeUpRef.current();
  }, [isActive, timeRemaining]);

  const pauseTimer = useCallback(() => {
    // Timer is paused by setting isActive to false from parent
  }, []);

  const percentage = (timeRemaining / initialTime) * 100;
  const isWarning = timeRemaining <= 5;
  const isCritical = timeRemaining <= 3;

  return {
    timeRemaining,
    percentage,
    isWarning,
    isCritical,
    resetTimer,
    pauseTimer,
  };
}

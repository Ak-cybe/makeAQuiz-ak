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

  // Reset timer when initialTime changes
  useEffect(() => {
    setTimeRemaining(initialTime);
  }, [initialTime]);

  // Timer countdown — depends only on isActive to avoid recreation
  useEffect(() => {
    if (!isActive) return;

    const interval = setInterval(() => {
      setTimeRemaining(prev => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [isActive]);

  useEffect(() => {
    if (isActive && timeRemaining === 0) onTimeUpRef.current();
  }, [isActive, timeRemaining]);

  const resetTimer = useCallback((newTime?: number) => {
    setTimeRemaining(newTime ?? initialTime);
  }, [initialTime]);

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

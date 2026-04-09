"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type UseLoadGuardOptions = {
  initialLoading?: boolean;
  timeoutMs?: number;
  timeoutMessage?: string;
  defaultErrorMessage?: string;
};

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_TIMEOUT_MESSAGE = "読み込みに時間がかかっています。再読み込みしてください。";
const DEFAULT_ERROR_MESSAGE = "不明なエラーが発生しました";

export function useLoadGuard({
  initialLoading = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  timeoutMessage = DEFAULT_TIMEOUT_MESSAGE,
  defaultErrorMessage = DEFAULT_ERROR_MESSAGE
}: UseLoadGuardOptions = {}) {
  const [loading, setLoading] = useState(initialLoading);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const timeoutIdRef = useRef<number | null>(null);

  const clearTimeoutMonitor = useCallback(() => {
    if (timeoutIdRef.current !== null) {
      window.clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = null;
    }
  }, []);

  const startTimeoutMonitor = useCallback(() => {
    clearTimeoutMonitor();
    timeoutIdRef.current = window.setTimeout(() => {
      setLoading(false);
      setErrorMessage(timeoutMessage);
      timeoutIdRef.current = null;
    }, timeoutMs);
  }, [clearTimeoutMonitor, timeoutMessage, timeoutMs]);

  const clearErrorMessage = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const resolveErrorMessage = useCallback(
    (error: unknown) => (error instanceof Error ? error.message : defaultErrorMessage),
    [defaultErrorMessage]
  );

  useEffect(() => {
    return () => {
      clearTimeoutMonitor();
    };
  }, [clearTimeoutMonitor]);

  return {
    loading,
    errorMessage,
    setLoading,
    setErrorMessage,
    clearErrorMessage,
    startTimeoutMonitor,
    clearTimeoutMonitor,
    resolveErrorMessage
  };
}

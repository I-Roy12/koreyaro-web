type FetchJsonOptions = RequestInit & {
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  onTimeout?: () => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

export async function fetchJsonWithTimeout<T>(
  input: RequestInfo | URL,
  options: FetchJsonOptions = {}
): Promise<{ response: Response; data: T }> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options;
  const controller = new AbortController();

  try {
    const response = await withTimeout(
      fetch(input, {
        ...init,
        signal: controller.signal
      }),
      timeoutMs,
      "通信がタイムアウトしました。時間をおいて再試行してください。",
      () => controller.abort()
    );

    const raw = await withTimeout(
      response.text(),
      timeoutMs,
      "レスポンスの解析がタイムアウトしました。再試行してください。"
    );

    const trimmed = raw.trim();
    if (!trimmed) {
      return { response, data: {} as T };
    }

    let data: T;
    try {
      data = JSON.parse(trimmed) as T;
    } catch {
      if (!response.ok) {
        throw new Error("サーバーエラーが発生しました。時間をおいて再試行してください。");
      }
      throw new Error("レスポンス形式が不正です。画面を再読み込みしてください。");
    }

    return { response, data };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("通信がタイムアウトしました。時間をおいて再試行してください。");
    }
    throw error;
  }
}

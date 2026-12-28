/**
 * Background autosave: the screen updates at once while quick successive edits
 * to the same record are merged and sent as one request, one at a time.
 * A failed save keeps its value so it can be retried without re-entering it.
 */
export type SaverStatus = "idle" | "saving" | "saved" | "error";

export type CoalescingSaver<T> = {
  schedule: (key: string, value: T) => void;
  /** Sends everything waiting now; resolves false when something failed. */
  flush: () => Promise<boolean>;
  hasPending: () => boolean;
};

export function createCoalescingSaver<T>(options: {
  save: (value: T, key: string) => Promise<unknown>;
  merge: (previous: T, next: T) => T;
  delayMs?: number;
  onStatus?: (status: SaverStatus) => void;
  onError?: (error: unknown) => void;
}): CoalescingSaver<T> {
  const { save, merge, delayMs = 500, onStatus, onError } = options;
  const waiting = new Map<string, T>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const running = new Map<string, Promise<void>>();

  const add = (key: string, value: T) => {
    const previous = waiting.get(key);
    waiting.set(key, previous === undefined ? value : merge(previous, value));
  };

  const arm = (key: string, delay: number) => {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => void run(key), delay),
    );
  };

  async function send(key: string, value: T) {
    let failed = false;
    try {
      await save(value, key);
    } catch (error) {
      failed = true;
      const newer = waiting.get(key);
      waiting.set(key, newer === undefined ? value : merge(value, newer));
      onError?.(error);
    }
    running.delete(key);
    if (failed) onStatus?.("error");
    else if (waiting.has(key)) arm(key, 0);
    else if (!waiting.size && !running.size) onStatus?.("saved");
  }

  function run(key: string): Promise<void> {
    clearTimeout(timers.get(key));
    timers.delete(key);
    const current = running.get(key);
    if (current) return current;
    const value = waiting.get(key);
    if (value === undefined) return Promise.resolve();
    waiting.delete(key);
    onStatus?.("saving");
    const job = send(key, value);
    running.set(key, job);
    return job;
  }

  return {
    schedule(key, value) {
      add(key, value);
      onStatus?.("saving");
      arm(key, delayMs);
    },
    async flush() {
      // First pass finishes requests in flight, second sends edits made meanwhile.
      await Promise.all([...running.values()]);
      await Promise.all([...waiting.keys()].map(run));
      return waiting.size === 0;
    },
    hasPending: () => waiting.size > 0 || running.size > 0,
  };
}

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { createCoalescingSaver, type CoalescingSaver, type SaverStatus } from "./coalescing-saver";

/** Autosave tied to a screen: flushes when it closes and warns before leaving the site. */
export function useAutoSaver<T>(
  save: (value: T, key: string) => Promise<unknown>,
  merge: (previous: T, next: T) => T,
): { saver: CoalescingSaver<T>; status: SaverStatus } {
  const [status, setStatus] = useState<SaverStatus>("idle");
  const saveRef = useRef(save);
  saveRef.current = save;

  const [saver] = useState(() =>
    createCoalescingSaver<T>({
      save: (value, key) => saveRef.current(value, key),
      merge,
      onStatus: setStatus,
      onError: (error) =>
        toast.error(error instanceof Error && error.message ? error.message : "تعذّر الحفظ.", {
          id: "auto-save-error",
        }),
    }),
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saver.hasPending()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void saver.flush();
    };
  }, [saver]);

  return { saver, status };
}

import { AlertTriangle, Check, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SaverStatus } from "../coalescing-saver";

export function AutoSaveStatus({ status, onRetry }: { status: SaverStatus; onRetry: () => void }) {
  return (
    <div role="status" className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
      {status === "saving" ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          جارٍ الحفظ…
        </>
      ) : status === "error" ? (
        <>
          <AlertTriangle className="size-3.5 text-destructive" />
          <span className="text-destructive">لم يُحفظ آخر تعديل</span>
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        </>
      ) : (
        <>
          <Check className="size-3.5" />
          {status === "saved" ? "تم الحفظ" : "الحفظ تلقائي"}
        </>
      )}
    </div>
  );
}

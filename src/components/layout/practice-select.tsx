"use client";

import { useEffect, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/lib/auth/use-auth";
import { cn } from "@/lib/utils";
import { useDemoStore } from "@/lib/store/demo-store";

/** Global practice scope. Bound to the store so the worklist follows it. */
export function PracticeSelect({ className }: { className?: string }) {
  const { roleKey, practiceIds, userId } = useAuth();
  const practices = useDemoStore((s) => s.practices);
  const selected = useDemoStore((s) => s.selectedPracticeId);
  const setSelected = useDemoStore((s) => s.setSelectedPractice);

  const visiblePractices = useMemo(() => {
    if (roleKey !== "ar_1") return practices;
    return practices.filter((p) => practiceIds.includes(p.id) || p.userIds.includes(userId));
  }, [roleKey, practices, practiceIds, userId]);

  const defaultPracticeId = visiblePractices.find((p) => p.status === "Active")?.id ?? visiblePractices[0]?.id ?? "";
  const value = visiblePractices.some((p) => p.id === selected) ? selected : defaultPracticeId;

  useEffect(() => {
    if (visiblePractices.length === 0) {
      if (selected !== "") setSelected("");
      return;
    }
    if (defaultPracticeId && !visiblePractices.some((p) => p.id === selected)) {
      setSelected(defaultPracticeId);
    }
  }, [defaultPracticeId, visiblePractices, selected, setSelected]);

  return (
    <Select value={value} onValueChange={setSelected} disabled={visiblePractices.length === 0}>
      <SelectTrigger
        aria-label="Practice"
        className={cn(
          "w-48 xl:w-56 border-white/15 bg-white/10 font-semibold text-white shadow-none transition-colors hover:bg-white/15 data-[state=open]:bg-white/15 dark:bg-white/10 dark:hover:bg-white/15 [&_svg]:text-white/70",
          className,
        )}
      >
        <SelectValue placeholder={visiblePractices.length === 0 ? "No practices assigned" : "Select practice"} />
      </SelectTrigger>
      <SelectContent align="end">
        {visiblePractices.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

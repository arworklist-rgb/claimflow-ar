"use client";

import { useMemo } from "react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MANUAL_DATA_INPUT } from "@/lib/templates";
import type { CustomField } from "@/lib/types";

interface TemplateHeaderSelectProps {
  value: string;
  onChange: (header: string) => void;
  customFields: CustomField[];
  usedHeaders?: string[];
  defaultOption?: string;
  groupLabel?: string;
  disabled?: boolean;
  "aria-label": string;
  className?: string;
}

/** Dropdown of Template Fields (excluding values already mapped on other rows), plus a default option. */
export function TemplateHeaderSelect({
  value,
  onChange,
  customFields,
  usedHeaders = [],
  defaultOption = MANUAL_DATA_INPUT,
  groupLabel = "Claim Template Fields",
  disabled,
  className,
  ...rest
}: TemplateHeaderSelectProps) {
  const { customOptions, normalizedValue } = useMemo(() => {
    const defaultLower = defaultOption.trim().toLowerCase();
    const valueLower = value.trim().toLowerCase();
    const usedSet = new Set(
      usedHeaders
        .map((h) => h.trim().toLowerCase())
        .filter((h) => h && h !== defaultLower && h !== valueLower),
    );

    const seenLower = new Set<string>();
    const canonicalByLower = new Map<string, string>([[defaultLower, defaultOption]]);

    const customLabels: string[] = [];
    for (const f of customFields) {
      const lower = f.label.trim().toLowerCase();
      if (!lower || seenLower.has(lower)) continue;
      seenLower.add(lower);
      canonicalByLower.set(lower, f.label);
      if (!usedSet.has(lower)) customLabels.push(f.label);
    }

    return {
      customOptions: customLabels,
      normalizedValue: canonicalByLower.get(valueLower) ?? (value.trim() ? value : defaultOption),
    };
  }, [customFields, usedHeaders, value, defaultOption]);

  return (
    <Select value={normalizedValue} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={rest["aria-label"]} className={className ?? "h-9 w-full bg-card"}>
        <SelectValue placeholder={defaultOption} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectItem value={defaultOption}>{defaultOption}</SelectItem>
        {customOptions.length > 0 && (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>{groupLabel}</SelectLabel>
              {customOptions.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectGroup>
          </>
        )}
      </SelectContent>
    </Select>
  );
}

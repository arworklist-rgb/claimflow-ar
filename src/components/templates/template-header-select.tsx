"use client";

import { useMemo } from "react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BUILT_IN_FIELDS, MANUAL_DATA_INPUT } from "@/lib/templates";
import type { CustomField } from "@/lib/types";

interface TemplateHeaderSelectProps {
  value: string;
  onChange: (header: string) => void;
  customFields: CustomField[];
  usedHeaders?: string[];
  disabled?: boolean;
  "aria-label": string;
  className?: string;
}

/** Dropdown of Built-in Fields and Custom Template Fields (excluding values already mapped on other rows), plus "Manual data input". */
export function TemplateHeaderSelect({
  value,
  onChange,
  customFields,
  usedHeaders = [],
  disabled,
  className,
  ...rest
}: TemplateHeaderSelectProps) {
  const { builtInOptions, customOptions, normalizedValue } = useMemo(() => {
    const valueLower = value.trim().toLowerCase();
    const usedSet = new Set(
      usedHeaders
        .map((h) => h.trim().toLowerCase())
        .filter((h) => h && h !== MANUAL_DATA_INPUT.toLowerCase() && h !== valueLower),
    );

    const builtInLabels: string[] = [];
    const seenLower = new Set<string>();
    const canonicalByLower = new Map<string, string>([[MANUAL_DATA_INPUT.toLowerCase(), MANUAL_DATA_INPUT]]);

    for (const f of BUILT_IN_FIELDS) {
      const lower = f.label.trim().toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      canonicalByLower.set(lower, f.label);
      if (!usedSet.has(lower)) builtInLabels.push(f.label);
    }

    const customLabels: string[] = [];
    for (const f of customFields) {
      const lower = f.label.trim().toLowerCase();
      if (!lower || seenLower.has(lower)) continue;
      seenLower.add(lower);
      canonicalByLower.set(lower, f.label);
      if (!usedSet.has(lower)) customLabels.push(f.label);
    }

    return {
      builtInOptions: builtInLabels,
      customOptions: customLabels,
      normalizedValue: canonicalByLower.get(valueLower) ?? value,
    };
  }, [customFields, usedHeaders, value]);

  return (
    <Select value={normalizedValue} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={rest["aria-label"]} className={className ?? "h-9 w-full bg-card"}>
        <SelectValue placeholder={MANUAL_DATA_INPUT} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectItem value={MANUAL_DATA_INPUT}>{MANUAL_DATA_INPUT}</SelectItem>
        {builtInOptions.length > 0 && (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Built-in Fields</SelectLabel>
              {builtInOptions.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectGroup>
          </>
        )}
        {customOptions.length > 0 && (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Custom Template Fields</SelectLabel>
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

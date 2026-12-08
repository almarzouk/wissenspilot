"use client";

import { useQuery } from "@tanstack/react-query";
import { LoadingState } from "@/components/app/states";
import { api, type S } from "@/lib/api";

export function useGroups() {
  return useQuery({ queryKey: ["groups"], queryFn: () => api<S<"GroupOut">[]>("/groups") });
}

/** Mehrfachauswahl von Gruppen als Checkbox-Liste. */
export function GroupPicker({
  value,
  onChange,
  legend,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  legend: string;
}) {
  const g = useGroups();
  if (g.isPending) return <LoadingState rows={3} />;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      {(g.data ?? []).map((grp) => {
        const on = value.includes(grp.id);
        return (
          <label key={grp.id} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm hover:bg-accent">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--primary)]"
              checked={on}
              onChange={() => onChange(on ? value.filter((x) => x !== grp.id) : [...value, grp.id])}
            />
            <span>
              <span className="block font-medium">{grp.name}</span>
              <span className="block text-xs text-muted-foreground">
                {grp.member_count} Mitglieder{grp.description ? ` · ${grp.description}` : ""}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

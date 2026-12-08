"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, type Paged, type Query } from "./api";

/** Einheitliche Query-Keys: [Ressource, Parameter] */
export const qk = {
  me: ["auth", "me"],
  list: (resource: string, q?: Query) =>
    q ? [resource, "list", q] : [resource, "list"],
  one: (resource: string, id: string) => [resource, "one", id],
};

export function useList<T>(resource: string, path: string, q?: Query, enabled = true) {
  return useQuery({
    queryKey: qk.list(resource, q),
    queryFn: () => api<Paged<T>>(path, { query: q }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useGet<T>(resource: string, path: string, q?: Query, enabled = true) {
  return useQuery({
    queryKey: q ? [resource, q] : [resource],
    queryFn: () => api<T>(path, { query: q }),
    enabled,
  });
}

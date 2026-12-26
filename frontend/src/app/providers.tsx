"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { ApiError } from "@/lib/api";
import { I18nProvider } from "@/lib/i18n";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: false,
            retry: (n, e) =>
              !(e instanceof ApiError && e.status < 500) && n < 2,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <I18nProvider>
        {children}
        <Toaster
          position="top-center"
          closeButton
          style={{ "--normal-bg": "var(--ink)", "--normal-border": "var(--ink)", "--normal-text": "#fff", "--border-radius": "2px", fontFamily: "inherit" } as React.CSSProperties}
          toastOptions={{ classNames: { icon: "text-mark", title: "text-[15px]", error: "[--normal-bg:var(--destructive)] [--normal-border:var(--destructive)] [&_[data-icon]]:text-white" } }}
        />
      </I18nProvider>
    </QueryClientProvider>
  );
}

"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const AiPanel = dynamic(() => import("@/components/ai/panel").then((mod) => mod.AiPanel), {
  ssr: false,
});

export interface AiUiContext {
  emailId?: string;
  subject?: string;
  folder?: string;
  mailbox?: string | null;
}

interface AiPromptRequest {
  id: number;
  prompt: string;
}

interface AiContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  context: AiUiContext;
  setContext: (context: AiUiContext) => void;
  request: AiPromptRequest | null;
  ask: (prompt: string) => void;
  clearRequest: () => void;
}

const AiContext = createContext<AiContextValue | null>(null);

export function AiProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [context, setContextState] = useState<AiUiContext>({ folder: "inbox" });
  const [request, setRequest] = useState<AiPromptRequest | null>(null);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  const setContext = useCallback((next: AiUiContext) => {
    setContextState((prev) => {
      if (
        prev.emailId === next.emailId &&
        prev.folder === next.folder &&
        prev.mailbox === next.mailbox &&
        prev.subject === next.subject
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const ask = useCallback((prompt: string) => {
    setRequest({ id: Date.now(), prompt });
    setOpen(true);
  }, []);

  const clearRequest = useCallback(() => setRequest(null), []);

  const value = useMemo<AiContextValue>(
    () => ({
      open,
      setOpen,
      toggle: () => setOpen((value) => !value),
      context,
      setContext,
      request,
      ask,
      clearRequest,
    }),
    [ask, clearRequest, context, open, request, setContext],
  );

  return (
    <AiContext.Provider value={value}>
      {children}
      {mounted ? <AiPanel /> : null}
    </AiContext.Provider>
  );
}

export function useAi(): AiContextValue {
  const context = useContext(AiContext);
  if (!context) throw new Error("useAi must be used inside AiProvider");
  return context;
}

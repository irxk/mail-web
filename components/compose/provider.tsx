"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  MAILBOXES,
  NOREPLY_MAILBOX,
  formatAddress,
  getMailbox,
  modeCanSend,
} from "@/config/mailboxes";
import { useAppData } from "@/components/shell/app-data";
import type { EmailRecord } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { ComposerPanel } from "@/components/compose/composer";
import type { ComposerContextValue, ComposerOpenOptions, ComposerState } from "@/components/compose/types";

const ComposerContext = createContext<ComposerContextValue | null>(null);

const EMPTY_STATE: ComposerState = {
  open: false,
  sessionId: 0,
  mode: "new",
  from: MAILBOXES[0]?.address ?? "",
  to: "",
  cc: "",
  bcc: "",
  showCcBcc: false,
  subject: "",
  text: "",
  threadId: null,
  inReplyTo: null,
  references: [],
  draftId: null,
};

function quoteText(email: EmailRecord): string {
  const quoted = (email.textBody || email.snippet || "")
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `\n\n---\n${formatDateTime(email.receivedAt)} に ${formatAddress(email.from)} からのメッセージ:\n${quoted}`;
}

function replySubject(subject: string): string {
  const trimmed = subject.trim();
  return /^re\s*:/i.test(trimmed) ? trimmed : `Re: ${trimmed || "(件名なし)"}`;
}

export function ComposerProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useAppData();
  const [state, setState] = useState<ComposerState>(EMPTY_STATE);

  const fallbackFrom = useMemo(() => {
    for (const mailbox of MAILBOXES) {
      const mailboxSettings = settings.mailboxes.find((entry) => entry.address === mailbox.address);
      if (mailboxSettings && modeCanSend(mailboxSettings.mode)) return mailbox.address;
    }
    return MAILBOXES[0]?.address ?? "";
  }, [settings.mailboxes]);

  const open = useCallback((next: Partial<ComposerState>) => {
    setState((prev) => ({
      ...EMPTY_STATE,
      from: fallbackFrom,
      ...next,
      open: true,
      sessionId: prev.sessionId + 1,
    }));
  }, [fallbackFrom]);

  const openNew = useCallback(
    (options: ComposerOpenOptions = {}) => {
      const candidate = getMailbox(options.from ?? fallbackFrom);
      open({ mode: "new", from: candidate?.address ?? fallbackFrom });
    },
    [fallbackFrom, open],
  );

  const openReply = useCallback(
    (email: EmailRecord, options?: { text?: string }) => {
      const mailboxSettings = settings.mailboxes.find(
        (entry) => entry.address === email.mailbox,
      );
      const from =
        mailboxSettings && modeCanSend(mailboxSettings.mode) ? email.mailbox : fallbackFrom;
      open({
        mode: "reply",
        from,
        to: email.from.address,
        subject: replySubject(email.subject),
        text: options?.text ?? quoteText(email),
        threadId: email.threadId,
        inReplyTo: email.messageId,
        references: email.messageId ? [...email.references, email.messageId].slice(-50) : email.references,
      });
    },
    [fallbackFrom, open, settings.mailboxes],
  );

  const openAiReply = useCallback(
    (email: EmailRecord, text: string) => {
      const mailboxSettings = settings.mailboxes.find(
        (entry) => entry.address === email.mailbox,
      );
      const from =
        mailboxSettings && modeCanSend(mailboxSettings.mode) ? email.mailbox : fallbackFrom;
      open({
        mode: "reply",
        from,
        to: email.from.address,
        subject: replySubject(email.subject),
        text,
        threadId: email.threadId,
        inReplyTo: email.messageId,
        references: email.messageId ? [...email.references, email.messageId].slice(-50) : email.references,
      });
    },
    [fallbackFrom, open, settings.mailboxes],
  );

  const openNoreplyClose = useCallback(
    (email: EmailRecord) => {
      open({
        mode: "noreply-close",
        from: NOREPLY_MAILBOX.address,
        to: email.from.address,
        subject: replySubject(email.subject),
        text: quoteText(email),
        threadId: email.threadId,
        inReplyTo: email.messageId,
        references: email.messageId ? [...email.references, email.messageId].slice(-50) : email.references,
      });
    },
    [open],
  );

  const openDraft = useCallback(
    (draft: EmailRecord) => {
      open({
        mode: "draft",
        from: draft.mailbox,
        to: draft.to.map((entry) => entry.address).join(", "),
        cc: draft.cc.map((entry) => entry.address).join(", "),
        bcc: draft.bcc.map((entry) => entry.address).join(", "),
        showCcBcc: draft.cc.length > 0 || draft.bcc.length > 0,
        subject: draft.subject,
        text: draft.textBody,
        threadId: draft.threadId,
        inReplyTo: draft.inReplyTo,
        references: draft.references,
        draftId: draft.id,
      });
    },
    [open],
  );

  const close = useCallback(() => {
    setState((prev) => ({ ...prev, open: false }));
  }, []);

  const patch = useCallback((next: Partial<ComposerState>) => {
    setState((prev) => ({ ...prev, ...next }));
  }, []);

  const value = useMemo<ComposerContextValue>(
    () => ({
      isOpen: state.open,
      openNew,
      openReply,
      openAiReply,
      openNoreplyClose,
      openDraft,
      close,
    }),
    [state.open, openNew, openReply, openAiReply, openNoreplyClose, openDraft, close],
  );

  return (
    <ComposerContext.Provider value={value}>
      {children}
      <ComposerPanel key={state.sessionId} state={state} onPatch={patch} onClose={close} />
    </ComposerContext.Provider>
  );
}

export function useComposer(): ComposerContextValue {
  const context = useContext(ComposerContext);
  if (!context) throw new Error("useComposer must be used inside ComposerProvider");
  return context;
}

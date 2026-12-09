import type { EmailRecord } from "@/lib/types";

export type ComposerMode = "new" | "reply" | "noreply-close" | "draft";

export interface ComposerState {
  open: boolean;
  sessionId: number;
  mode: ComposerMode;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  showCcBcc: boolean;
  subject: string;
  text: string;
  threadId: string | null;
  inReplyTo: string | null;
  references: string[];
  draftId: string | null;
}

export interface ComposerOpenOptions {
  from?: string;
}

export interface ComposerContextValue {
  isOpen: boolean;
  openNew: (options?: ComposerOpenOptions) => void;
  openReply: (email: EmailRecord, options?: { text?: string }) => void;
  openAiReply: (email: EmailRecord, text: string) => void;
  openNoreplyClose: (email: EmailRecord) => void;
  openDraft: (draft: EmailRecord) => void;
  close: () => void;
}

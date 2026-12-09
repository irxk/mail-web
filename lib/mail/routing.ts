import {
  DEFAULT_AGGREGATE_MAILBOX,
  MAIL_DOMAIN,
  MAILBOXES,
  NOREPLY_MAILBOX,
  resolveLocalAddress,
} from "@/config/mailboxes";
import type { EmailFolder, RoutingSettings } from "@/lib/types";

export interface RouteResult {
  status: "routed" | "rejected" | "spam";
  mailbox: string | null;
  recipient: string | null;
  plusTag: string | null;
  catchAll: boolean;
  reason?: string;
}

function findRecipient(recipients: string[]): string | null {
  return (
    recipients.find((address) => address.trim().toLowerCase().endsWith(`@${MAIL_DOMAIN}`)) ??
    null
  );
}

/**
 * Resolve an inbound envelope recipient to a configured mailbox.
 * Handles plus tags and the catch-all policy in one place.
 */
export function routeInbound(recipients: string[], settings: RoutingSettings): RouteResult {
  const recipient = findRecipient(recipients);
  if (!recipient) {
    return {
      status: "rejected",
      mailbox: null,
      recipient: null,
      plusTag: null,
      catchAll: false,
      reason: "not_a_domain_recipient",
    };
  }

  const { mailbox, tag } = resolveLocalAddress(recipient);
  const plusTag = settings.plusTagEnabled ? tag : null;

  if (mailbox) {
    return {
      status: "routed",
      mailbox: mailbox.address,
      recipient,
      plusTag,
      catchAll: false,
    };
  }

  const policy = settings.catchAll;
  if (policy.mode === "reject") {
    return {
      status: "rejected",
      mailbox: null,
      recipient,
      plusTag,
      catchAll: true,
      reason: "catch_all_rejected",
    };
  }

  const target =
    (policy.target && MAILBOXES.find((entry) => entry.address === policy.target)?.address) ??
    DEFAULT_AGGREGATE_MAILBOX;

  return {
    status: policy.mode === "spam" ? "spam" : "routed",
    mailbox: target,
    recipient,
    plusTag,
    catchAll: true,
    reason: policy.mode === "spam" ? "catch_all_spam" : "catch_all_aggregate",
  };
}

/** Inbound is blocked for send-only boxes except the dedicated noreply rules. */
export function inboundAllowed(
  mailboxAddress: string,
  mode: string,
  isNoreply: boolean,
): boolean {
  if (isNoreply) return true;
  if (mailboxAddress === NOREPLY_MAILBOX.address) return true;
  return mode === "send_receive" || mode === "receive_only";
}

export function defaultInboxFolder(): EmailFolder {
  return "inbox";
}

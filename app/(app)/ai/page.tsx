import { AiWorkspace } from "@/components/ai/workspace";
import type { AiUiContext } from "@/components/ai/provider";

export const metadata = { title: "Sena AI" };

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function single(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function AiPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const emailId = single(query.emailId).slice(0, 200);
  const subject = single(query.subject).slice(0, 300);
  const folder = single(query.folder).slice(0, 40);
  const mailbox = single(query.mailbox).slice(0, 320);

  const initialContext: AiUiContext | undefined =
    emailId || subject || folder
      ? {
          emailId: emailId || undefined,
          subject: subject || undefined,
          folder: folder || "inbox",
          mailbox: mailbox || null,
        }
      : undefined;

  return <AiWorkspace initialContext={initialContext} />;
}

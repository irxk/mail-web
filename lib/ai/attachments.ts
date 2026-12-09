import type { EmailRecord } from "@/lib/types";
import { downloadAttachment } from "@/lib/storage";

export interface AttachmentBundle {
  text: string;
  files: { name: string; data: Uint8Array; mediaType: string }[];
  names: string[];
  skipped: number;
}

const MAX_FILE = 4 * 1024 * 1024;
const MAX_TOTAL = 8 * 1024 * 1024;
const TEXT_LIMIT = 16000;

function isTextLike(contentType: string, name: string): boolean {
  if (contentType.startsWith("text/")) return true;
  if (/^(application\/(json|xml|javascript|x-yaml|yaml|csv)|message\/rfc822)$/i.test(contentType)) {
    return true;
  }
  return /\.(txt|md|markdown|csv|json|xml|html?|log|ya?ml)$/i.test(name);
}

export async function extractAttachments(email: EmailRecord): Promise<AttachmentBundle> {
  const bundle: AttachmentBundle = { text: "", files: [], names: [], skipped: 0 };
  let total = 0;
  let textUsed = 0;

  for (const attachment of email.attachments.slice(0, 5)) {
    if (!attachment.storagePath || attachment.truncated) {
      bundle.skipped += 1;
      continue;
    }
    if (attachment.size > MAX_FILE) {
      bundle.skipped += 1;
      continue;
    }
    const downloaded = await downloadAttachment(attachment.storagePath);
    if (!downloaded) {
      bundle.skipped += 1;
      continue;
    }
    if (total + downloaded.data.byteLength > MAX_TOTAL) {
      bundle.skipped += 1;
      continue;
    }
    total += downloaded.data.byteLength;
    bundle.names.push(attachment.filename);

    const contentType = attachment.contentType || downloaded.contentType;
    if (contentType === "application/pdf" || /\.pdf$/i.test(attachment.filename)) {
      bundle.files.push({
        name: attachment.filename,
        data: downloaded.data,
        mediaType: "application/pdf",
      });
      continue;
    }
    if (isTextLike(contentType, attachment.filename)) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(downloaded.data);
      const remaining = Math.max(0, TEXT_LIMIT - textUsed);
      if (remaining > 0) {
        const slice = text.slice(0, remaining);
        bundle.text += `\n--- ${attachment.filename} ---\n${slice}\n`;
        textUsed += slice.length;
      }
      continue;
    }
    bundle.skipped += 1;
  }

  return bundle;
}

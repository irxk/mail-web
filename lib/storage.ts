import { ATTACHMENT_BUCKET, getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase/client";

interface MemoryAttachment {
  data: Uint8Array;
  contentType: string;
  createdAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __senaAttachmentStore?: Map<string, MemoryAttachment>;
};

function memoryStore(): Map<string, MemoryAttachment> {
  if (!globalStore.__senaAttachmentStore) {
    globalStore.__senaAttachmentStore = new Map();
  }
  // Keep demo memory bounded.
  const store = globalStore.__senaAttachmentStore;
  if (store.size > 200) {
    const oldest = Array.from(store.entries())
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .slice(0, store.size - 200);
    for (const [key] of oldest) store.delete(key);
  }
  return store;
}

export async function putAttachment(
  path: string,
  data: Uint8Array,
  contentType: string,
): Promise<boolean> {
  if (hasSupabaseConfig()) {
    try {
      const { error } = await getSupabaseAdmin()
        .storage.from(ATTACHMENT_BUCKET)
        .upload(path, data, { contentType, upsert: true });
      if (error) {
        console.error("[storage] upload failed", error.message);
        return false;
      }
      return true;
    } catch (error) {
      console.error("[storage] upload threw", error);
      return false;
    }
  }
  memoryStore().set(path, { data, contentType, createdAt: Date.now() });
  return true;
}

export type AttachmentReadResult =
  | { kind: "data"; data: Uint8Array; contentType: string }
  | { kind: "url"; url: string };

/** Always returns bytes (used by the AI worker for PDF/text parsing). */
export async function downloadAttachment(
  path: string,
): Promise<{ data: Uint8Array; contentType: string } | null> {
  const memory = memoryStore().get(path);
  if (memory) return { data: memory.data, contentType: memory.contentType };

  if (!hasSupabaseConfig()) return null;
  try {
    const { data, error } = await getSupabaseAdmin().storage.from(ATTACHMENT_BUCKET).download(path);
    if (error || !data) return null;
    const buffer = await data.arrayBuffer();
    return {
      data: new Uint8Array(buffer),
      contentType: data.type || "application/octet-stream",
    };
  } catch {
    return null;
  }
}

export async function readAttachment(path: string): Promise<AttachmentReadResult | null> {
  const memory = memoryStore().get(path);
  if (memory) return { kind: "data", data: memory.data, contentType: memory.contentType };

  if (!hasSupabaseConfig()) return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .storage.from(ATTACHMENT_BUCKET)
      .createSignedUrl(path, 60);
    if (error || !data?.signedUrl) return null;
    return { kind: "url", url: data.signedUrl };
  } catch {
    return null;
  }
}

export function attachmentPath(emailId: string, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "attachment";
  return `inbound/${emailId}/${safe}`;
}

/** Demo seed helper — never touches Supabase Storage. */
export function putDemoAttachment(path: string, data: Uint8Array, contentType: string): void {
  memoryStore().set(path, { data, contentType, createdAt: Date.now() });
}

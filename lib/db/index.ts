import type { Repository } from "@/lib/db/repository";
import { getDemoRepository } from "@/lib/db/demo-repository";
import { getSupabaseRepository } from "@/lib/db/supabase-repository";

/**
 * Demo data is a local-development convenience only.
 *
 * It is never used in a production build, even if `DEMO_MODE` is left on by
 * mistake. Real deployments must configure Supabase, otherwise the app shows
 * a setup screen instead of fake mail.
 */
export function isDemoMode(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DEMO_MODE === "true";
}

/** True when both Supabase credentials are present. */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or set DEMO_MODE=true for local development.",
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

let repository: Repository | null = null;

/**
 * Repository factory. Demo mode must be requested explicitly on a local
 * development server; otherwise Supabase is required.
 */
export function getRepository(): Repository {
  if (repository) return repository;

  if (isDemoMode()) {
    repository = getDemoRepository();
    return repository;
  }

  if (!isDatabaseConfigured()) {
    throw new DatabaseNotConfiguredError();
  }

  repository = getSupabaseRepository();
  return repository;
}

export type { Repository } from "@/lib/db/repository";

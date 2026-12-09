"use client";

import { createContext, useContext } from "react";
import type { AppSettings, MailCounts, MailboxSettings, UiSettings } from "@/lib/types";

export interface ClientUser {
  email: string;
  name: string;
  image?: string | null;
}

export interface ClientSettings {
  ui: UiSettings;
  mailboxes: MailboxSettings[];
}

export interface AppData {
  user: ClientUser;
  counts: MailCounts;
  settings: ClientSettings;
  demo: boolean;
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ value, children }: { value: AppData; children: React.ReactNode }) {
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppData {
  const context = useContext(AppDataContext);
  if (!context) throw new Error("useAppData must be used inside AppDataProvider");
  return context;
}

export function useMailboxSettings(address: string): MailboxSettings | null {
  const { settings } = useAppData();
  return settings.mailboxes.find((entry) => entry.address === address) ?? null;
}

export type { AppSettings };

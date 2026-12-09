"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useState } from "react";
import { AppDataProvider, type AppData } from "@/components/shell/app-data";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { ToastProvider } from "@/components/shell/toast";
import { ComposerProvider } from "@/components/compose/provider";
import { AiProvider } from "@/components/ai/provider";

export function AppShell({ data, children }: { data: AppData; children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AppDataProvider value={data}>
        <ToastProvider>
          <ComposerProvider>
            <AiProvider>
              <ShellLayout>{children}</ShellLayout>
            </AiProvider>
          </ComposerProvider>
        </ToastProvider>
      </AppDataProvider>
    </MotionConfig>
  );
}

function ShellLayout({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden bg-white">
      <aside className="hidden w-[238px] shrink-0 border-r border-line lg:block">
        <Sidebar variant="desktop" />
      </aside>

      <AnimatePresence>
        {drawerOpen ? (
          <>
            <motion.div
              key="drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-transparent lg:hidden"
              aria-hidden="true"
            />
            <motion.aside
              key="drawer"
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-[270px] border-r border-line bg-white lg:hidden"
            >
              <Sidebar
                variant="mobile"
                onNavigate={() => setDrawerOpen(false)}
                onClose={() => setDrawerOpen(false)}
              />
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setDrawerOpen(true)} />
        <main className="min-h-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

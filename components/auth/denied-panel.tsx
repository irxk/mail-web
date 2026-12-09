"use client";

import { motion } from "framer-motion";
import { Lock } from "lucide-react";
import { signInWithGoogle } from "@/app/actions/auth";

export function DeniedPanel() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-[420px] text-center"
    >
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line">
        <Lock size={18} strokeWidth={1.25} aria-hidden="true" />
      </span>
      <h1 className="mt-7 text-[22px] font-medium tracking-[-0.03em]">アクセスできません</h1>
      <p className="mx-auto mt-4 max-w-[330px] text-[12.5px] leading-6 text-muted">
        このアカウントには Sena Mail へのアクセス権がありません。
        許可された Google アカウントでサインインし直してください。
      </p>
      <form action={signInWithGoogle} className="mt-8">
        <button
          type="submit"
          className="h-10 w-full rounded-[5px] border border-ink bg-white text-[12.5px] font-medium transition-colors duration-150 hover:bg-hover"
        >
          別のアカウントでサインイン
        </button>
      </form>
      <p className="mt-6 text-[10px] uppercase tracking-[0.2em] text-zinc-400">
        access restricted — senaf.me
      </p>
    </motion.div>
  );
}

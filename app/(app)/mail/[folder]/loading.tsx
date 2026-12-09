import { cn } from "@/lib/cn";

function Bar({ className }: { className?: string }) {
  return <div className={cn("rounded-[2px] bg-zinc-100", className)} aria-hidden="true" />;
}

/**
 * Shown immediately when switching folders, so a slow data fetch never looks
 * like a frozen page. Pure neutral skeleton — no color, no shadow.
 */
export default function MailFolderLoading() {
  return (
    <div className="flex h-full min-h-0 w-full" aria-busy="true" aria-label="読み込み中">
      <div className="flex h-full min-h-0 w-full flex-col border-line lg:w-[380px] lg:shrink-0 lg:border-r xl:w-[410px]">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
          <Bar className="h-3 w-24" />
          <Bar className="h-2.5 w-10" />
        </div>
        <div className="space-y-1 p-2">
          {Array.from({ length: 7 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-2 rounded-[4px] px-2.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <Bar className="h-2.5 w-1/3" />
                <Bar className="h-2 w-8" />
              </div>
              <Bar className="h-2.5 w-4/5" />
              <Bar className="h-2 w-3/5" />
            </div>
          ))}
        </div>
      </div>

      <section className="hidden min-h-0 min-w-0 flex-1 items-center justify-center lg:flex">
        <Bar className="h-3 w-40" />
      </section>
    </div>
  );
}

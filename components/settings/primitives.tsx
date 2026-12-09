"use client";

import { motion } from "framer-motion";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/cn";

export const inputClass =
  "h-9 w-full rounded-[4px] border border-line bg-white px-2.5 text-[12px] text-ink outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400 disabled:bg-hover disabled:text-zinc-400";

export const textareaClass =
  "w-full rounded-[4px] border border-line bg-white px-3 py-2.5 text-[12px] leading-5 text-ink outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400";

export function Card({
  title,
  description,
  children,
  action,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[5px] border border-line bg-white">
      {title ? (
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
          <div>
            <h3 className="text-[12px] font-medium tracking-tight">{title}</h3>
            {description ? (
              <p className="mt-0.5 text-[10px] leading-4 text-muted">{description}</p>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      <div className="px-4">{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="grid gap-1.5 border-b border-line py-3.5 last:border-b-0 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-6">
      <div>
        <label htmlFor={htmlFor} className="text-[11.5px] font-medium text-ink">
          {label}
        </label>
        {hint ? <p className="mt-1 text-[9.5px] leading-4 text-zinc-400">{hint}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(textareaClass, props.className)} />;
}

export function Select({
  value,
  onChange,
  children,
  disabled,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  children: React.ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <select
        value={value}
        onChange={onChange}
        disabled={disabled}
        aria-label={ariaLabel}
        className={cn(inputClass, "appearance-none pr-8")}
      >
        {children}
      </select>
      <ChevronDown
        size={13}
        strokeWidth={1.5}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
      />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[20px] w-[34px] shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-50",
        checked ? "border-ink bg-ink" : "border-line bg-selected",
      )}
    >
      <motion.span
        aria-hidden="true"
        animate={{ x: checked ? 15 : 1 }}
        transition={{ type: "spring", stiffness: 560, damping: 38 }}
        className={cn(
          "absolute top-[3px] h-[12px] w-[12px] rounded-full",
          checked ? "bg-white" : "bg-white",
        )}
      />
    </button>
  );
}

export function SaveBar({
  dirty,
  saving,
  status,
  onSave,
  label = "変更を保存",
}: {
  dirty: boolean;
  saving: boolean;
  status: "idle" | "saved" | "error";
  onSave: () => void;
  label?: string;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex items-center justify-between gap-4 border-t border-line bg-white px-4 py-3 sm:-mx-8 sm:px-8">
      <span className="text-[10px] text-zinc-400">
        {saving ? "保存中…" : dirty ? "未保存の変更があります" : status === "saved" ? "保存しました" : ""}
      </span>
      <button
        type="button"
        onClick={onSave}
        disabled={!dirty || saving}
        className="h-8 rounded-[4px] bg-ink px-4 text-[11px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-30"
      >
        {label}
      </button>
    </div>
  );
}

export function TagListEditor({
  values,
  onChange,
  placeholder,
  description,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  description?: string;
}) {
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((value) => (
          <span
            key={value}
            className="flex items-center gap-1 rounded-[3px] border border-line bg-white py-1 pl-2 pr-1 text-[10.5px] text-zinc-600"
          >
            {value}
            <button
              type="button"
              aria-label={`${value} を削除`}
              onClick={() => onChange(values.filter((entry) => entry !== value))}
              className="flex h-4 w-4 items-center justify-center rounded-[2px] text-zinc-400 hover:bg-selected hover:text-ink"
            >
              <X size={10} strokeWidth={1.5} />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5">
        <TagAdder
          placeholder={placeholder}
          onAdd={(value) => {
            if (!values.includes(value)) onChange([...values, value]);
          }}
        />
      </div>
      {description ? <p className="mt-1.5 text-[9.5px] text-zinc-400">{description}</p> : null}
    </div>
  );
}

function TagAdder({
  placeholder,
  onAdd,
}: {
  placeholder?: string;
  onAdd: (value: string) => void;
}) {
  return (
    <TagAdderInner placeholder={placeholder} onAdd={onAdd} />
  );
}

function TagAdderInner({
  placeholder,
  onAdd,
}: {
  placeholder?: string;
  onAdd: (value: string) => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const input = form.elements.namedItem("tag") as HTMLInputElement;
        const value = input.value.trim();
        if (!value) return;
        onAdd(value);
        input.value = "";
      }}
      className="flex flex-1 gap-1.5"
    >
      <input
        name="tag"
        placeholder={placeholder ?? "追加して Enter"}
        className={inputClass + " h-8 flex-1 text-[11px]"}
        autoComplete="off"
      />
      <button
        type="submit"
        className="h-8 shrink-0 rounded-[4px] border border-line px-3 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
      >
        追加
      </button>
    </form>
  );
}

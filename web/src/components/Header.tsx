"use client";

import type { AppLanguage, UiCopy } from "@/lib/i18n";

interface HeaderProps {
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  copy: UiCopy;
}

export function Header({ language, onLanguageChange, copy }: HeaderProps) {
  return (
    <header className="w-full border-b border-zinc-800 bg-[#121214]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-100">
            NS
          </span>
          <span className="text-base font-semibold tracking-tight text-zinc-100">
            NoticeSaathi
          </span>
          <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs text-zinc-400 sm:inline-block">
            {copy.brandTag}
          </span>
        </div>

        <div
          role="group"
          aria-label={copy.languageSwitchAria}
          className="inline-flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-1"
        >
          <button
            type="button"
            onClick={() => onLanguageChange("English")}
            aria-pressed={language === "English"}
            className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition ${
              language === "English"
                ? "bg-zinc-100 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange("Hindi")}
            aria-pressed={language === "Hindi"}
            className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition ${
              language === "Hindi"
                ? "bg-zinc-100 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>
    </header>
  );
}

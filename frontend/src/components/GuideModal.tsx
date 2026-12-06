"use client";

import React, { useEffect } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import { ThemeLangControls } from "@/components/ThemeLangControls";

interface GuideModalProps {
  onClose: () => void;
}

export function GuideModal({ onClose }: GuideModalProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.guideTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      style={{ background: "var(--bg-backdrop)" }}
    >
      <div
        className="s-bg bd w-full max-w-[680px] max-h-[88vh] flex flex-col overflow-hidden"
        style={{ borderTop: "2px solid var(--fg)" }}
      >
        <div className="bd-ink-b s-panel flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 shrink-0">
          <div>
            <div className="text-[11px] tracking-[0.12em] uppercase font-bold">
              {t.guideTitle}
            </div>
            <p className="mut text-[12px] mt-1 mb-0 leading-[1.45]">{t.guideSubtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            <ThemeLangControls />
            <button type="button" className="b" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2">
          {t.guideItems.map((item, idx) => (
            <div
              key={item.title}
              className={idx === 0 ? "py-3.5 flex gap-4 items-start" : "py-3.5 flex gap-4 items-start bd-t"}
            >
              <span className="m text-[22px] font-light leading-none shrink-0 pt-0.5">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <h3 className="text-[13px] font-semibold m-0">{item.title}</h3>
                <p className="mut text-[12.5px] leading-[1.55] mt-1 mb-0">{item.body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="bd-t s-panel flex items-center justify-end px-5 py-3 shrink-0">
          <button type="button" className="b p" onClick={onClose}>
            {t.guideStartBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

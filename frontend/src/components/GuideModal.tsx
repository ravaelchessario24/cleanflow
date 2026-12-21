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
      <div className="s-canvas bd w-full max-w-[660px] max-h-[88vh] flex flex-col overflow-hidden">
        <div className="bd-b s-panel flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold m-0">{t.guideTitle}</h2>
            <p className="mut text-[12px] mt-1 mb-0 leading-[1.45]">{t.guideSubtitle}</p>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeLangControls />
            <button type="button" className="b ghost" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2">
          {t.guideItems.map((item, idx) => (
            <div
              key={item.title}
              className={idx === 0 ? "py-3.5 flex gap-3.5 items-start" : "py-3.5 flex gap-3.5 items-start bd-t"}
            >
              <span className="score-chip shrink-0 mt-0.5">
                <strong>{idx + 1}</strong>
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

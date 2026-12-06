"use client";

import React from "react";
import { usePreferences } from "@/context/PreferencesContext";

export function ThemeLangControls() {
  const { theme, lang, setTheme, setLang } = usePreferences();

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="m seg">
        <button
          type="button"
          className={theme === "light" ? "seg-i on" : "seg-i"}
          onClick={() => setTheme("light")}
          aria-label="Light mode"
          title="Light mode"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3" />
          </svg>
        </button>
        <button
          type="button"
          className={theme === "dark" ? "seg-i on" : "seg-i"}
          onClick={() => setTheme("dark")}
          aria-label="Dark mode"
          title="Dark mode"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" />
          </svg>
        </button>
      </div>
      <div className="m seg">
        <button
          type="button"
          className={lang === "id" ? "seg-i on" : "seg-i"}
          onClick={() => setLang("id")}
        >
          ID
        </button>
        <button
          type="button"
          className={lang === "en" ? "seg-i on" : "seg-i"}
          onClick={() => setLang("en")}
        >
          EN
        </button>
      </div>
    </div>
  );
}

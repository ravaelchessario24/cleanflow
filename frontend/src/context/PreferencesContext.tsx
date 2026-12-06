"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type Locale = "en" | "id";

interface PreferencesContextValue {
  theme: ThemeMode;
  lang: Locale;
  setTheme: (next: ThemeMode) => void;
  setLang: (next: Locale) => void;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  theme: "light",
  lang: "en",
  setTheme: () => {},
  setLang: () => {},
});

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [lang, setLangState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem("cf_theme");
      const savedLang = window.localStorage.getItem("cf_lang");
      if (savedTheme === "dark" || savedTheme === "light") {
        setThemeState(savedTheme);
      }
      if (savedLang === "id" || savedLang === "en") {
        setLangState(savedLang);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("lt", "dk");
    root.classList.add(theme === "dark" ? "dk" : "lt");
    root.lang = lang;
    try {
      window.localStorage.setItem("cf_theme", theme);
      window.localStorage.setItem("cf_lang", lang);
    } catch {
      // Ignore storage access restrictions
    }
  }, [theme, lang]);

  const setTheme = (next: ThemeMode) => setThemeState(next);
  const setLang = (next: Locale) => setLangState(next);

  return (
    <PreferencesContext.Provider value={{ theme, lang, setTheme, setLang }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext);
}

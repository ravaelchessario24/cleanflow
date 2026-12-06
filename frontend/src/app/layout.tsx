import type { Metadata } from "next";
import { PreferencesProvider } from "@/context/PreferencesContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "CleanFlow — Tabular Data Profiling & Cleaning Workbench",
  description:
    "Non-destructive tabular data profiling, deterministic ETL cleaning pipeline, and Pandas code generator.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="lt" suppressHydrationWarning>
      <body>
        <PreferencesProvider>{children}</PreferencesProvider>
      </body>
    </html>
  );
}

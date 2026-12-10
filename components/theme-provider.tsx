"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";

type Theme = "light" | "dark";
export type AppFont = "ibm-plex" | "cairo" | "tajawal" | "noto" | "almarai" | "amiri" | "system";
type ThemeContextValue = { theme: Theme; setTheme: (theme: Theme) => void; toggleTheme: () => void; font: AppFont; setFont: (font: AppFont) => void };

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [font, setFont] = useState<AppFont>("ibm-plex");
  const [loaded, setLoaded] = useState(false);

  useLayoutEffect(() => {
    try {
      const saved = window.localStorage.getItem("flody-theme");
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
        document.documentElement.dataset.theme = saved;
      }
      const savedFont = window.localStorage.getItem("flody-font") as AppFont | null;
      if (savedFont && ["ibm-plex", "cairo", "tajawal", "noto", "almarai", "amiri", "system"].includes(savedFont)) {
        setFont(savedFont);
        document.documentElement.dataset.font = savedFont;
      }
    } catch {
      // Keep the default theme if browser storage is unavailable.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!loaded) return;
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("flody-theme", theme);
    } catch {
      // The current tab still uses the selected theme if storage is unavailable.
    }
  }, [theme, loaded]);

  useEffect(() => {
    if (!loaded) return;
    document.documentElement.dataset.font = font;
    try { window.localStorage.setItem("flody-font", font); } catch { /* Keep the selection active for this tab. */ }
  }, [font, loaded]);

  useEffect(() => {
    function syncPreference(event: StorageEvent) {
      if (event.key === "flody-theme" && (event.newValue === "dark" || event.newValue === "light")) setTheme(event.newValue);
      if (event.key === "flody-font" && event.newValue && ["ibm-plex", "cairo", "tajawal", "noto", "almarai", "amiri", "system"].includes(event.newValue)) setFont(event.newValue as AppFont);
    }
    window.addEventListener("storage", syncPreference);
    return () => window.removeEventListener("storage", syncPreference);
  }, []);

  const toggleTheme = useCallback(() => setTheme((current) => (current === "light" ? "dark" : "light")), []);
  const value = useMemo(() => ({ theme, setTheme, toggleTheme, font, setFont }), [theme, toggleTheme, font]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}

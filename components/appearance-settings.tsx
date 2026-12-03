"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme, type AppFont } from "@/components/theme-provider";

const fonts: { id: AppFont; name: string; sample: string; style: string }[] = [
  { id: "ibm-plex", name: "IBM Plex Sans Arabic", sample: "منصة Flody لإدارة البريد", style: "'IBM Plex Sans Arabic', sans-serif" },
  { id: "cairo", name: "Cairo", sample: "منصة Flody لإدارة البريد", style: "'Cairo', sans-serif" },
  { id: "tajawal", name: "Tajawal", sample: "منصة Flody لإدارة البريد", style: "'Tajawal', sans-serif" },
  { id: "noto", name: "Noto Sans Arabic", sample: "منصة Flody لإدارة البريد", style: "'Noto Sans Arabic', sans-serif" },
  { id: "almarai", name: "Almarai", sample: "منصة Flody لإدارة البريد", style: "'Almarai', sans-serif" },
  { id: "amiri", name: "Amiri", sample: "منصة Flody لإدارة البريد", style: "'Amiri', serif" },
  { id: "system", name: "Tahoma", sample: "منصة Flody لإدارة البريد", style: "Tahoma, Arial, sans-serif" },
];

export function AppearanceSettings() {
  const { theme, setTheme, font, setFont } = useTheme();
  return <section className="appearance-settings">
    <header className="appearance-heading"><div><h2>المظهر</h2></div></header>
    <section className="panel appearance-section"><div className="appearance-section-heading"><div><h3>الوضع</h3></div></div><div className="appearance-theme-options" role="radiogroup" aria-label="اختيار الوضع">
      <button type="button" role="radio" aria-checked={theme === "light"} className={`appearance-theme-option ${theme === "light" ? "appearance-option-selected" : ""}`} onClick={() => setTheme("light")}><span className="appearance-option-icon"><Sun size={18} /></span><span><b>الوضع النهاري</b><small>ألوان فاتحة ومريحة</small></span><i /></button>
      <button type="button" role="radio" aria-checked={theme === "dark"} className={`appearance-theme-option ${theme === "dark" ? "appearance-option-selected" : ""}`} onClick={() => setTheme("dark")}><span className="appearance-option-icon"><Moon size={18} /></span><span><b>الوضع الليلي</b><small>ألوان داكنة للبيئة منخفضة الإضاءة</small></span><i /></button>
    </div></section>
    <div className="appearance-divider" role="separator" />
    <section className="panel appearance-section"><div className="appearance-section-heading"><div><h3>خط النظام</h3></div></div><div className="appearance-font-options" role="radiogroup" aria-label="اختيار خط النظام">{fonts.map((option) => <button type="button" role="radio" aria-checked={font === option.id} key={option.id} className={`appearance-font-option ${font === option.id ? "appearance-option-selected" : ""}`} onClick={() => setFont(option.id)}><span className="appearance-font-sample" style={{ fontFamily: option.style }}>{option.sample}</span><span className="appearance-font-name">{option.name}</span><i /></button>)}</div></section>
  </section>;
}

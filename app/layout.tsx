import type { Metadata } from "next";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Flody | البريد الحكومي",
  description: "منصة Flody لإدارة ومتابعة البريد الصادر والوارد.",
  applicationName: "Flody",
  icons: {
    icon: "/brand/flody.png",
    apple: "/brand/flody.png",
  },
  openGraph: {
    title: "Flody | البريد الحكومي",
    description: "منصة Flody لإدارة ومتابعة البريد الصادر والوارد.",
    images: [{ url: "/brand/flodyFlag.png", width: 1760, height: 880, alt: "شعار Flody" }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('flody-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;var f=localStorage.getItem('flody-font');if(['ibm-plex','cairo','tajawal','noto','almarai','amiri','system'].includes(f))document.documentElement.dataset.font=f}catch(e){}` }} /></head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

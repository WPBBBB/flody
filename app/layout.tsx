import type { Metadata } from "next";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "البريد الحكومي | هيئة الحشد الشعبي",
  description: "منصة إدارة ومتابعة البريد الصادر والوارد في هيئة الحشد الشعبي.",
  applicationName: "البريد الحكومي",
  icons: {
    icon: "/brand/flody.png",
    apple: "/brand/flody.png",
  },
  openGraph: {
    title: "البريد الحكومي | هيئة الحشد الشعبي",
    description: "منصة إدارة ومتابعة البريد الصادر والوارد في هيئة الحشد الشعبي.",
    images: [{ url: "/brand/flodyFlag.png", width: 1760, height: 880, alt: "شعار Flody" }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

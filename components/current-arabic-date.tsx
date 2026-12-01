"use client";

import { useEffect, useState } from "react";

export function CurrentArabicDate({ className }: { className?: string }) {
  const [date, setDate] = useState("");
  useEffect(() => {
    setDate(new Intl.DateTimeFormat("ar-IQ", {
      timeZone: "Asia/Baghdad",
      calendar: "gregory",
      numberingSystem: "latn",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date()));
  }, []);
  return <span className={className} suppressHydrationWarning>{date}</span>;
}

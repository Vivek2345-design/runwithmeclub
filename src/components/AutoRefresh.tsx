"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-fetches the page every few seconds while something is pending, for up to ten minutes. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let tries = 0;
    const t = setInterval(() => {
      if (++tries > 75) return clearInterval(t);
      router.refresh();
    }, 8000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}

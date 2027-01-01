"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour for a dialog: while it is open the focus moves into it and Tab stays inside, Escape closes it,
 * and afterwards the focus goes back to where it was.
 */
export function useDialogFocus<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const onClose = useRef(close);
  useEffect(() => {
    onClose.current = close;
  });
  useEffect(() => {
    const root = box.current;
    if (!open || !root) return;
    const before = document.activeElement as HTMLElement | null;
    const inside = () => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    (root.querySelector<HTMLElement>("[data-autofocus]") ?? inside()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose.current();
      if (e.key !== "Tab") return;
      const items = inside();
      if (!items.length) return;
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : at === items.length - 1 ? 0 : at + 1;
      e.preventDefault();
      items[next].focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus();
    };
  }, [open]);
  return box;
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, ViewTransition } from "react";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Soft shake. Restarts the animation even if the element has shaken before. */
export function shake(el: Element) {
  el.classList.remove("shake");
  void (el as HTMLElement).offsetWidth; // makes the browser notice the class is gone
  el.classList.add("shake");
}

/** After the server rejects a form: shake what is wrong and take the visitor to the first of them. */
export function revealErrors(form: HTMLElement | null) {
  const bad = form?.querySelectorAll<HTMLElement>('[aria-invalid="true"], [data-form-error]');
  if (!bad?.length) return;
  bad.forEach((el) => shake(el.closest("[data-field]") ?? el));
  bad[0].focus({ preventScroll: true });
  bad[0].scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
}

/** Shakes any field the browser itself rejects on submit, on every form of the site. */
export function InvalidShake() {
  useEffect(() => {
    const on = (e: Event) => {
      const el = e.target as HTMLInputElement;
      shake(el.closest("[data-field]") ?? (el.type === "checkbox" ? el.closest("label") : null) ?? el);
    };
    document.addEventListener("invalid", on, true);
    return () => document.removeEventListener("invalid", on, true);
  }, []);
  return null;
}

/** Shakes its content each time it is shown again (for error messages). */
export function ShakeOnRender({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) shake(ref.current);
  });
  return <div ref={ref}>{children}</div>;
}

/** Moves a highlight to whichever item has data-active. "line" draws it as an underline. */
export function useGlide(active: string | null, shape: "fill" | "line" = "fill") {
  const box = useRef<HTMLElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = box.current;
    const pill = mark.current;
    if (!root || !pill) return;
    const place = () => {
      const on = root.querySelector<HTMLElement>("[data-active]");
      if (!on?.offsetWidth) {
        pill.style.opacity = "0";
        delete root.dataset.ready;
        delete pill.dataset.animate;
        return;
      }
      const line = shape === "line";
      pill.style.transform = `translate(${on.offsetLeft + (line ? 12 : 0)}px, ${on.offsetTop + (line ? on.offsetHeight - 6 : 0)}px)`;
      pill.style.width = `${on.offsetWidth - (line ? 24 : 0)}px`;
      pill.style.height = line ? "2px" : `${on.offsetHeight}px`;
      pill.style.opacity = "1";
      root.dataset.ready = "";
      // Animate only after the first placement, so it never flies in from the corner.
      requestAnimationFrame(() => { pill.dataset.animate = ""; });
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(root);
    return () => resize.disconnect();
  }, [active, shape]);
  return { box, mark };
}

const DIRECTIONS = { "nav-forward": "slide-forward", "nav-back": "slide-back" };

/** Page slide. Keyed on the path, so changing a filter does not replay it. */
export function PageSlide({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <ViewTransition key={path} default="none" enter={{ ...DIRECTIONS, default: "page" }} exit={{ ...DIRECTIONS, default: "page" }}>
      <div>{children}</div>
    </ViewTransition>
  );
}

/** The site header, which shrinks once the page is scrolled. */
export function ScrollHeader({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // Two thresholds, so the change in height can't make it flicker between the two states.
    const on = () => {
      const el = ref.current;
      if (!el) return;
      if (window.scrollY > 56) el.dataset.scrolled = "";
      else if (window.scrollY < 8) delete el.dataset.scrolled;
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header ref={ref} className="site-header sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur" style={{ viewTransitionName: "site-header" }}>
      {children}
    </header>
  );
}

/** Main navigation: the underline draws on hover and glides to the current page. */
export function NavBar({ items }: { items: readonly (readonly [string, string])[] }) {
  const path = usePathname();
  const active = items.find(([href]) => path === href || path.startsWith(`${href}/`))?.[0] ?? null;
  const { box, mark } = useGlide(active, "line");
  return (
    <nav ref={box} className="glide hidden items-center gap-1 md:flex" aria-label="Main">
      {items.map(([href, label]) => (
        <Link key={href} href={href} data-active={href === active ? "" : undefined} aria-current={href === active ? "page" : undefined}
          className={`nav-link rounded-lg px-3 py-2 text-sm font-medium hover:bg-surface-2 hover:text-ink ${href === active ? "text-ink" : "text-muted"}`}>
          {label}
        </Link>
      ))}
      <span ref={mark} className="glide-pill glide-line" aria-hidden="true" />
    </nav>
  );
}

/** Filter tabs whose highlight slides to the chosen one, on click, before the server has answered. */
export function GlideTabs({ tabs, active, label }: { tabs: { id: string; href: string; label: string }[]; active: string; label: string }) {
  const [seen, setSeen] = useState(active);
  const [picked, setPicked] = useState<string | null>(null);
  if (seen !== active) {
    setSeen(active);
    setPicked(null);
  }
  const current = picked ?? active;
  const { box, mark } = useGlide(current);
  return (
    <nav ref={box} aria-label={label} className="glide glide-segment">
      <span ref={mark} className="glide-pill" aria-hidden="true" />
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} scroll={false} onClick={() => setPicked(t.id)} data-active={t.id === current ? "" : undefined} aria-current={t.id === current ? "page" : undefined} className="glide-tab">
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** A small headline with a button, shown once `after` has scrolled away and hidden while `hideOn` is on screen. */
export function StickyCta({ after, hideOn, children }: { after: string; hideOn: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const start = document.querySelector(after);
    const bar = ref.current;
    if (!start || !bar) return;
    const onScreen = new Set<Element>();
    let passed = false;
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === start) passed = !e.isIntersecting && e.boundingClientRect.top < 0;
        else if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
      bar.toggleAttribute("data-show", passed && onScreen.size === 0);
    });
    [start, ...document.querySelectorAll(hideOn)].forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [after, hideOn]);
  return <div ref={ref} className="sticky-cta">{children}</div>;
}

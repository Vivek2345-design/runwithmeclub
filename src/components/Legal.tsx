import Link from "next/link";
import { LEGAL_ENTITY } from "@/lib/brand";

export function Legal({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="container-x max-w-3xl py-14">
      <Link href="/" className="text-sm text-muted hover:text-ink">&larr; Home</Link>
      <h1 className="mt-3 text-4xl font-extrabold">{title}</h1>
      <p className="mt-2 text-sm text-muted">Last updated {updated}</p>
      <p className="mt-1 text-sm text-muted">This website belongs to <strong className="text-ink">{LEGAL_ENTITY}</strong>.</p>
      <div className="prose-club mt-8">{children}</div>
    </article>
  );
}

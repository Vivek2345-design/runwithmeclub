import Link from "next/link";

/** Previous and Next for a long list. Shows nothing when everything fits on one page. */
export function Pager({ page, pages, href, label = "Pages" }: { page: number; pages: number; href: (page: number) => string; label?: string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
      <span>Page {page} of {pages}</span>
      <span className="flex gap-2">
        {page > 1 && <Link className="btn btn-sm" href={href(page - 1)}>Previous</Link>}
        {page < pages && <Link className="btn btn-sm" href={href(page + 1)}>Next</Link>}
      </span>
    </nav>
  );
}

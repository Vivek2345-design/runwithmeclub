/** Turns ?page= from the address bar into skip/take: a whole number, at least 1, never past the last page. */
export function paging(raw: string | undefined, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(raw)) || 1));
  return { page, pages, skip: (page - 1) * size, take: size };
}

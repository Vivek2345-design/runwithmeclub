/** Grey shapes that stand in for a page while it loads. */
export function Bone({ className = "" }: { className?: string }) {
  return <span className={`skeleton ${className}`} aria-hidden="true" />;
}

export function Loading({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`skeleton-page ${className}`} role="status">
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

export function CardBones({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card !p-0">
          <Bone className="h-28 !rounded-b-none" />
          <div className="space-y-3 p-4"><Bone className="h-5 w-3/4" /><Bone className="h-4 w-1/2" /><Bone className="h-4 w-2/3" /></div>
        </div>
      ))}
    </div>
  );
}

/** Heading, a row of figures and a list: the shape of most member and admin pages. */
export function DashboardBones() {
  return (
    <Loading className="space-y-6">
      <div className="space-y-2"><Bone className="h-8 w-56" /><Bone className="h-4 w-80 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Bone key={i} className="h-28" />)}</div>
      <div className="card space-y-4">{Array.from({ length: 5 }, (_, i) => <Bone key={i} className="h-10" />)}</div>
    </Loading>
  );
}

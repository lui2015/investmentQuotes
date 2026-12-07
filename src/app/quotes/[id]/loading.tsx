export default function Loading() {
  const cardStyle = {
    background: "var(--t-bg-card)",
    borderColor: "var(--t-border)",
    borderRadius: "var(--t-radius)",
  } as const;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-12 animate-pulse" aria-label="名言详情加载中">
      <div className="h-4 w-40 rounded mb-6" style={{ background: "var(--t-bg-tag)" }} />

      <div className="p-5 sm:p-8 md:p-12 border mb-8" style={cardStyle}>
        <div className="h-12 w-12 rounded mb-6" style={{ background: "var(--t-bg-tag)" }} />
        <div className="space-y-3 mb-6">
          <div className="h-7 w-full rounded" style={{ background: "var(--t-bg-tag)" }} />
          <div className="h-7 w-11/12 rounded" style={{ background: "var(--t-bg-tag)" }} />
          <div className="h-7 w-2/3 rounded" style={{ background: "var(--t-bg-tag)" }} />
        </div>
        <div className="border-t pt-6 flex items-center gap-4" style={{ borderColor: "var(--t-border)" }}>
          <div className="w-12 h-12 rounded-full shrink-0" style={{ background: "var(--t-bg-tag)" }} />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded" style={{ background: "var(--t-bg-tag)" }} />
            <div className="h-3 w-48 rounded" style={{ background: "var(--t-bg-tag)" }} />
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="p-6 border h-32" style={cardStyle} />
        ))}
      </div>
    </div>
  );
}

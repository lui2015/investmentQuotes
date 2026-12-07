export default function Loading() {
  const cardStyle = {
    background: "var(--t-bg-card)",
    borderColor: "var(--t-border)",
    borderRadius: "var(--t-radius)",
  } as const;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 animate-pulse" aria-label="大师详情加载中">
      <div className="h-4 w-48 rounded mb-8" style={{ background: "var(--t-bg-tag)" }} />

      <div className="p-8 md:p-12 border mb-12" style={cardStyle}>
        <div className="flex flex-col md:flex-row gap-8">
          <div className="w-24 h-24 rounded-full shrink-0" style={{ background: "var(--t-bg-tag)" }} />
          <div className="flex-1 space-y-4">
            <div className="h-9 w-56 rounded" style={{ background: "var(--t-bg-tag)" }} />
            <div className="h-4 w-72 max-w-full rounded" style={{ background: "var(--t-bg-tag)" }} />
            <div className="h-16 w-full rounded" style={{ background: "var(--t-bg-tag)" }} />
          </div>
        </div>
      </div>

      <div className="h-7 w-40 rounded mb-6" style={{ background: "var(--t-bg-tag)" }} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="p-6 border h-48" style={cardStyle} />
        ))}
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <main className="wrap py-12" role="status">
      Loading workspace…
      <div className="grid grid-cols-2 gap-5 mt-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="animate-pulse rounded-xl bg-zinc-800 h-32" />
        ))}
      </div>
    </main>
  );
}

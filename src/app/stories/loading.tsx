export default function Loading() {
  return (
    <main id="main" className="wrap discovery">
      <h1>Explore Stories</h1>
      <p role="status" className="my-5">
        Loading stories…
      </p>
      <div className="story-grid" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skeleton" />
        ))}
      </div>
    </main>
  );
}

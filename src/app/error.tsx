"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-screen place-content-center gap-5 text-center">
      <h1>Stories couldn’t load.</h1>
      <button className="btn primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}

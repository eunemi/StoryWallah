"use client";
export default function AccountError({ reset }: { reset: () => void }) {
  return (
    <section className="account-box">
      <h1>Account data unavailable</h1>
      <p>We couldn’t load this section. Please try again.</p>
      <button className="btn outline-btn" onClick={reset}>
        Retry
      </button>
    </section>
  );
}

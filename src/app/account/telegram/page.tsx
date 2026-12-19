import { requireAccount } from "@/auth/server";
import { telegram } from "@/account/data";
import { ConnectionStatus } from "@/account/Sections";
export default async function Telegram() {
  await requireAccount("/account/telegram");
  const connection = await telegram();
  return (
    <>
      <h1>Telegram</h1>
      <div className="account-box">
        <ConnectionStatus connection={connection} />
        <div className="flex flex-wrap gap-3 mt-5">
          {connection ? (
            <>
              <button className="btn outline-btn" disabled>
                Disconnect account
              </button>
              <button className="btn primary" disabled>
                Reconnect account
              </button>
            </>
          ) : (
            <button className="btn primary" disabled>
              Connect Telegram
            </button>
          )}
        </div>
      </div>
      <section className="account-box">
        <h2>How linking will work</h2>
        <ol className="instructions">
          <li>Start here to generate a short-lived, single-use link.</li>
          <li>
            Open the link in Telegram and confirm your account with the official
            bot.
          </li>
          <li>Return here to review the verified connection.</li>
        </ol>
        <p>
          Connection changes are unavailable until Phase 09. Never share a
          linking code. A username alone cannot verify ownership.
        </p>
      </section>
    </>
  );
}

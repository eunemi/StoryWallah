import { requireAccount } from "@/auth/server";
import { telegram } from "@/account/data";
import { ConnectionStatus } from "@/account/Sections";
import { connection } from "@/telegram/actions";
import { Connect, Join } from "@/telegram/Controls";
import { links, hash } from "@/telegram/core";
import Link from "next/link";
export default async function Telegram() {
  const { id } = await requireAccount("/account/telegram");
  const [account, status] = await Promise.all([telegram(), connection()]);
  const items =
    account && status && !status.disconnecting ? (await links(id)).items : [];
  return (
    <>
      <h1>Telegram</h1>
      <section className="account-box">
        <ConnectionStatus connection={account} />
        <Connect linked={!!account} initial={status} />
      </section>
      {account ? (
        <section className="account-box" id="channels">
          <h2>Private channels</h2>
          <p>
            Use your connected Telegram account. Each personal link lasts up to
            15 minutes. Never forward it.
          </p>
          {items.map((row) => {
            const code = hash(row.eid + ":" + row.channel);
            return (
              <div className="tg-row" key={code}>
                <div>
                  <strong>{row.title}</strong>
                  <p>
                    Episodes {row.first_ep}–{row.last_ep}
                  </p>
                </div>
                {row.joined ? <span>Joined</span> : <Join code={code} />}
              </div>
            );
          })}
          {!items.length && (
            <p>
              No channels are ready yet.{" "}
              <Link href="/account/library">Check your library →</Link>
            </p>
          )}
        </section>
      ) : (
        <section className="account-box">
          <h2>Connect securely</h2>
          <ol className="instructions">
            <li>Generate a personal link. It expires in ten minutes.</li>
            <li>Tap Start in the official bot and check the numeric ID.</li>
            <li>Return to this browser to confirm. Never share the link.</li>
          </ol>
        </section>
      )}
    </>
  );
}

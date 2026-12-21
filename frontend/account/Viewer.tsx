"use client";
import {
  createContext,
  useContext,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { setBookmark } from "@/backend/account/actions";
import { useLibrary } from "@/frontend/components/library";
type Saved = { ids: string[] } | null;
const Viewer = createContext({
  signedIn: false,
  saved: [] as string[],
  busy: false,
  toggle: (() => {}) as (id: string) => void,
});
export const useViewer = () => useContext(Viewer);
export function ViewerProvider({
  account,
  children,
}: {
  account: Saved;
  children: ReactNode;
}) {
  const local = useLibrary();
  const [busy, start] = useTransition();
  const [error, setError] = useState(false);
  const saved = account?.ids ?? local.saved;
  const toggle = (id: string) => {
    if (!account) {
      local.toggle(id);
      return;
    }
    start(async () => {
      try {
        setError(!(await setBookmark(id, !saved.includes(id))));
      } catch {
        setError(true);
      }
    });
  };
  return (
    <Viewer.Provider value={{ signedIn: !!account, saved, busy, toggle }}>
      {children}
      {error && (
        <div className="save-error" role="alert">
          Couldn’t update saved stories.{" "}
          <button onClick={() => setError(false)}>Dismiss</button>
        </div>
      )}
    </Viewer.Provider>
  );
}

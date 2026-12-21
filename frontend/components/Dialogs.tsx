"use client";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";
export function Dialog({
  title,
  children,
  close,
  back,
  wide = false,
  drawer = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  back?: () => void;
  wide?: boolean;
  drawer?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>("input[type=search]")?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "drawer" : wide ? "wide" : ""}
      aria-labelledby={titleId}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-title">
          {back && (
            <button className="round shrink-0" aria-label="Back" onClick={back}>
              <ChevronLeft />
            </button>
          )}
          <h2 id={titleId}>{title}</h2>
          <button
            className="round ml-auto shrink-0"
            aria-label="Close"
            onClick={close}
          >
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

type Props = { open: boolean; title: string; busy: boolean; onClose: () => void; children: ReactNode };

/** Native modal supplies keyboard focus containment and restores focus on close. */
export function QuestionDrawer({ open, title, busy, onClose, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={dialogRef} className="question-drawer" aria-label={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="drawer-shell"><header className="drawer-header"><div><span className="section-kicker">QUESTION DETAILS</span><h2>{title}</h2></div><button type="button" className="outline drawer-close" onClick={onClose} disabled={busy} aria-label="Close question editor">Close</button></header><div className="drawer-body">{children}</div></div>
  </dialog>;
}

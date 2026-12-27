/* ── Getting a book's PDF from the student's other device ──
   The sheet over books/transfer.ts. It starts looking the moment it opens and
   says the one thing the student has to do: open Alpha on the device that has
   the book. Closing it while the file is crossing leaves it crossing (the
   shelf shows how far); closing it while still looking stops looking. */

import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Sheet, btn, tokens } from '../ui/kit';
import { formatBytes } from './files';
import type { Book } from './model';
import { fileHub, onFileHub, type FileHub, type TransferFailure, type TransferState } from './transfer';

/** This account's hub, or null while Learn has no line to other devices. */
export const useFileHub = (owner: string): FileHub | null =>
  useSyncExternalStore(onFileHub, useCallback(() => fileHub(owner), [owner]));

const nothing = () => () => undefined;

export const useTransfer = (hub: FileHub | null, fingerprint: string): TransferState | null =>
  useSyncExternalStore(hub?.subscribe ?? nothing, () => hub?.stateOf(fingerprint) ?? null);

export const isMoving = (s: TransferState | null): boolean => !!s && (s.phase === 'connecting' || s.phase === 'receiving' || s.phase === 'checking');

export const percentOf = (s: TransferState): number => (s.total ? Math.min(100, Math.floor((s.got / s.total) * 100)) : 0);

const FAILED: Record<TransferFailure, string> = {
  nobody: "No other device answered. Open Alpha on the one that has this book, then try again.",
  blocked: "Your devices found each other but couldn't connect. Put both on the same Wi-Fi and try again.",
  damaged: "The file didn't arrive in one piece, so it wasn't kept. Try again.",
  full: 'This device is out of space for books. Remove one to make room.',
  unsupported: "This browser can't receive files from another device. Add the PDF here instead.",
  error: "Couldn't save the file. Try again.",
};

interface Props {
  hub: FileHub | null;
  book: Book;
  dark: boolean;
  onAddByHand: () => void;
  onRead: () => void;
  onClose: () => void;
}

export function GetFileSheet({ hub, book, dark, onAddByHand, onRead, onClose }: Props) {
  const t = tokens(dark);
  const state = useTransfer(hub, book.fingerprint);
  const phase = state?.phase ?? 'looking';

  useEffect(() => { hub?.request(book.fingerprint); }, [hub, book.fingerprint]);

  const readRef = useRef(onRead);
  readRef.current = onRead;
  useEffect(() => { if (phase === 'done') readRef.current(); }, [phase]);

  const close = () => {
    if (hub && !isMoving(hub.stateOf(book.fingerprint))) hub.cancel(book.fingerprint);
    onClose();
  };

  const title = !hub ? 'This PDF is on another device.'
    : phase === 'failed' ? "Couldn't get it."
      : phase === 'looking' ? 'Open Alpha on your other device.'
        : phase === 'connecting' ? 'Found it. Connecting…'
          : phase === 'checking' ? 'Checking the file…' : 'Getting your book…';

  const header = (
    <div className="px-5 md:px-7 py-5">
      <p className={`text-[10px] font-bold uppercase tracking-[0.06em] font-ui ${dark ? 'text-zinc-500' : 'text-zinc-400'}`} style={{ overflowWrap: 'anywhere' }}>{book.title} · {formatBytes(book.bytes)}</p>
      <h2 className={`font-display text-xl mt-1 ${t.heading}`} role="status">{title}</h2>
    </div>
  );
  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={() => { close(); onAddByHand(); }} className={`text-[12px] font-ui underline underline-offset-2 ${t.muted}`}>Add the PDF here instead</button>
      <span className="flex gap-2">
        <button type="button" onClick={close} className={`${btn} h-11 px-5 ${t.ghost}`}>{isMoving(state) ? 'Keep going in the background' : 'Close'}</button>
        {hub && phase === 'failed' && state?.why !== 'unsupported' && (
          <button type="button" onClick={() => hub.request(book.fingerprint)} className={`${btn} h-11 px-5 ${t.primary}`}>Try again</button>
        )}
      </span>
    </div>
  );

  return (
    <Sheet dark={dark} onClose={close} label={`Get ${book.title}`} width="md:w-[520px]" header={header} footer={footer}>
      <div className="px-5 md:px-7 py-6 space-y-4">
        {!hub && <p className={`text-sm font-ui ${t.body}`}>Alpha can't reach your other devices right now. Add the same PDF here and your marks come with it.</p>}
        {hub && phase === 'failed' && <p className={`text-sm font-ui ${t.body}`}>{FAILED[state?.why ?? 'error']}</p>}
        {hub && phase === 'looking' && (
          <>
            <p className={`text-sm font-ui ${t.body}`}>Use the laptop or phone you added this book on, signed in to the same account. Any tab will do. It starts by itself.</p>
            <div className="bk-bar is-looking" aria-hidden="true"><span /></div>
          </>
        )}
        {hub && isMoving(state) && state && (
          <>
            <div className="bk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentOf(state)} aria-label="Received">
              <span style={{ width: `${Math.max(3, percentOf(state))}%` }} />
            </div>
            <p className={`text-[13px] font-ui tabular-nums ${t.body}`}>
              {state.total ? `${formatBytes(state.got)} of ${formatBytes(state.total)}` : 'Starting…'}
            </p>
            <p className={`text-[12px] font-ui ${t.muted}`}>Keep Alpha open on both devices until it's here.</p>
          </>
        )}
        {hub && phase !== 'failed' && (
          <p className={`text-[12px] font-ui ${t.muted}`}>You do this once. The file comes straight from your other device and is never stored on our servers.</p>
        )}
      </div>
    </Sheet>
  );
}

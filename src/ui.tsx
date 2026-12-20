import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function Status({ label, tone = 'neutral', announce = false }: { label: string; tone?: string; announce?: boolean }) {
  return <span className={`sg-status tone-${tone}`} role={announce ? 'status' : undefined}><i aria-hidden="true" />{label}</span>;
}

export function Panel({ title, description, action, children, className = '' }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`sg-panel ${className}`}>
    <div className="sg-panel-head">
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
      {action}
    </div>
    {children}
  </section>;
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return <div className="sg-empty"><Icon /><strong>{title}</strong><p>{children}</p></div>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog className="sg-dialog" ref={ref} aria-labelledby="dialog-title" onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <h2 id="dialog-title">{title}</h2>
    {children}
  </dialog>;
}

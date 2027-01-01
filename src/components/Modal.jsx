import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons.jsx';

export function Modal({ title, subtitle, size, children, footer, onClose, testId = 'modal', labelledBy, className }) {
  const modalRef = useRef(null);
  const lastFocus = useRef(null);
  useEffect(() => {
    lastFocus.current = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose && onClose(); return; }
      if (e.key === 'Tab' && modalRef.current) {
        const items = Array.from(modalRef.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === modalRef.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      if (!modalRef.current) return;
      const target = modalRef.current.querySelector('[data-autofocus], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea, button:not(.modal-close)');
      try { (target || modalRef.current).focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
      if (lastFocus.current && document.contains(lastFocus.current)) { try { lastFocus.current.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
    };
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose && onClose(); }}>
      <div ref={modalRef} className={'modal' + (size ? ' ' + size : '') + (className ? ' ' + className : '')} role="dialog" aria-modal="true" aria-label={title} aria-labelledby={labelledBy} tabIndex={-1} data-testid={testId}>
        <div className="modal-head">
          <div className="grow">
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn modal-close" aria-label="Close dialog" data-testid="modal-close" onClick={onClose}><Icon name="close" size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({ title, subtitle, children, confirmLabel = 'Confirm', danger, onConfirm, onClose, busy = false, confirmTestId = 'confirm-action' }) {
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      testId="confirm-dialog"
      footer={
        <>
          <button type="button" className="btn secondary" data-testid="confirm-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={'btn ' + (danger ? 'danger' : 'primary')} data-testid={confirmTestId} onClick={onConfirm} disabled={busy}>{confirmLabel}</button>
        </>
      }
    >
      <div className="small" style={{ lineHeight: 1.65, color: 'var(--ink-2)' }}>{children}</div>
    </Modal>
  );
}

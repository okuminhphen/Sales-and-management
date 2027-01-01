import {
  useEffect,
  useId,
  useRef,
  type ChangeEventHandler,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { FaSearch, FaTimes } from "react-icons/fa";

import { Button, FeedbackState, IconButton, Surface } from "../../ui";
import "./AdminOperations.scss";

export type AdminPageHeaderProps = {
  action?: ReactNode;
  description: string;
  eyebrow?: string;
  title: string;
};

export function AdminPageHeader({ action, description, eyebrow, title }: AdminPageHeaderProps) {
  return (
    <header className="hs-admin-operation-header">
      <div>
        {eyebrow && <p className="hs-admin-operation-header__eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {action && <div className="hs-admin-operation-header__action">{action}</div>}
    </header>
  );
}

export type AdminToolbarProps = {
  children?: ReactNode;
  onClear?: () => void;
  onSearchChange: (value: string) => void;
  resultCount: number;
  searchPlaceholder?: string;
  searchValue: string;
};

export function AdminToolbar({
  children,
  onClear,
  onSearchChange,
  resultCount,
  searchPlaceholder = "Tìm kiếm...",
  searchValue,
}: AdminToolbarProps) {
  const searchId = useId();
  return (
    <Surface as="section" className="hs-admin-toolbar" aria-label="Bộ lọc dữ liệu">
      <div className="hs-admin-toolbar__search">
        <label htmlFor={searchId}>Tìm kiếm</label>
        <FaSearch aria-hidden="true" />
        <input
          id={searchId}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          type="search"
          value={searchValue}
        />
      </div>
      {children && <div className="hs-admin-toolbar__filters">{children}</div>}
      <p aria-live="polite" className="hs-admin-toolbar__count">{resultCount} kết quả</p>
      {onClear && (
        <Button disabled={!searchValue} onClick={onClear} size="sm" variant="ghost">
          Xóa bộ lọc
        </Button>
      )}
    </Surface>
  );
}

export type DataTableShellProps = {
  caption: string;
  children: ReactNode;
  empty?: boolean;
  emptyAction?: ReactNode;
  emptyMessage?: string;
  emptyTitle?: string;
  error?: string | null;
  loading?: boolean;
  onRetry?: () => void;
};

export function DataTableShell({
  caption,
  children,
  empty = false,
  emptyAction,
  emptyMessage = "Chưa có dữ liệu phù hợp.",
  emptyTitle = "Không có kết quả",
  error,
  loading = false,
  onRetry,
}: DataTableShellProps) {
  if (loading) {
    return <FeedbackState message="Vui lòng chờ trong giây lát." state="loading" title="Đang tải dữ liệu" />;
  }
  if (error) {
    return (
      <FeedbackState
        action={onRetry ? <Button onClick={onRetry} variant="secondary">Thử lại</Button> : undefined}
        message={error}
        state="error"
        title="Không thể tải dữ liệu"
      />
    );
  }
  if (empty) {
    return <FeedbackState action={emptyAction} message={emptyMessage} state="empty" title={emptyTitle} />;
  }
  return (
    <Surface className="hs-admin-table-shell">
      <div aria-label={caption} className="hs-admin-table-shell__scroll" role="region" tabIndex={0}>
        <table>
          <caption>{caption}</caption>
          {children}
        </table>
      </div>
    </Surface>
  );
}

type AdminFieldOption = { label: string; value: string };

export type AdminFormFieldProps = {
  autoComplete?: string;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  id?: string;
  label: string;
  name: string;
  onChange: ChangeEventHandler<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;
  options?: readonly AdminFieldOption[];
  placeholder?: string;
  required?: boolean;
  rows?: number;
  type?: "date" | "datetime-local" | "email" | "password" | "select" | "tel" | "text" | "textarea" | "number";
  value: string | null | undefined;
};

export function AdminFormField({
  autoComplete,
  disabled,
  error,
  helperText,
  id,
  label,
  name,
  onChange,
  options = [],
  placeholder,
  required,
  rows = 3,
  type = "text",
  value,
}: AdminFormFieldProps) {
  const generatedId = useId();
  const controlId = id ?? `hs-admin-field-${generatedId}`;
  const errorId = `${controlId}-error`;
  const helperId = `${controlId}-helper`;
  const describedBy = [helperText ? helperId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const shared = {
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : undefined,
    disabled,
    id: controlId,
    name,
    onChange,
    required,
    value: value ?? "",
  };

  return (
    <div className="hs-admin-form-field">
      <label htmlFor={controlId}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      {type === "select" ? (
        <select {...shared} onChange={onChange as ChangeEventHandler<HTMLSelectElement>}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : type === "textarea" ? (
        <textarea {...shared} onChange={onChange as ChangeEventHandler<HTMLTextAreaElement>} placeholder={placeholder} rows={rows} />
      ) : (
        <input {...shared} autoComplete={autoComplete} onChange={onChange as ChangeEventHandler<HTMLInputElement>} placeholder={placeholder} type={type} />
      )}
      {helperText && <p className="hs-admin-form-field__helper" id={helperId}>{helperText}</p>}
      {error && <p className="hs-admin-form-field__error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}

export type AdminDialogProps = {
  children: ReactNode;
  description?: string;
  footer?: ReactNode;
  onClose: () => void;
  open: boolean;
  portal?: boolean;
  title: string;
};

export function AdminDialog({ children, description, footer, onClose, open, portal = false, title }: AdminDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )];
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyboard);
    const timer = window.setTimeout(() => {
      if (dialogRef.current?.contains(document.activeElement)) return;
      // A form starts at its first field. Starting at the buttons below would scroll a long form past its title.
      const initial = dialogRef.current?.querySelector<HTMLElement>('form :is(input, select, textarea):not([disabled], [type="hidden"])')
        ?? dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")
        ?? dialogRef.current?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      initial?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyboard);
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;
  const content = (
    <div className="hs-admin-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className="hs-admin-dialog"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header>
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <IconButton label="Đóng hộp thoại" onClick={onClose}><FaTimes /></IconButton>
        </header>
        <div className="hs-admin-dialog__body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    </div>
  );
  return portal && typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export type ConfirmDialogProps = {
  confirmLabel?: string;
  description: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  open: boolean;
  title: string;
};

export function ConfirmDialog({
  confirmLabel = "Xác nhận",
  description,
  loading,
  onCancel,
  onConfirm,
  open,
  title,
}: ConfirmDialogProps) {
  return (
    <AdminDialog
      description={description}
      footer={<><Button data-autofocus onClick={onCancel} variant="secondary">Hủy</Button><Button loading={loading} onClick={onConfirm} variant="danger">{confirmLabel}</Button></>}
      onClose={onCancel}
      open={open}
      title={title}
    >
      <p className="hs-admin-dialog__warning">Thao tác này có thể ảnh hưởng đến dữ liệu vận hành.</p>
    </AdminDialog>
  );
}

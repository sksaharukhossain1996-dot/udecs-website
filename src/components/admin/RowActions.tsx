import React from 'react';

// Boss 5:25 PM: har list me har row par saaf "Edit" aur "Delete".
// Desktop par text buttons, mobile par tap-friendly (44px min height), labels English.
const editCls =
  'inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBCFB9] bg-white px-3 py-2 min-h-[40px] text-sm font-semibold text-[#17385b] disabled:opacity-40 disabled:cursor-not-allowed';
const delCls =
  'inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 min-h-[40px] text-sm font-semibold text-red-700 disabled:opacity-40 disabled:cursor-not-allowed';

export function RowActions({
  onEdit,
  onDelete,
  disabled,
  disabledReason,
}: {
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <div className="flex items-center gap-2 justify-end">
      <button
        type="button"
        onClick={onEdit}
        disabled={disabled}
        title={disabled ? disabledReason || 'Not available for this row' : 'Edit this record'}
        aria-label="Edit"
        className={editCls}
      >
        Edit
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={disabled}
        title={disabled ? disabledReason || 'Not available for this row' : 'Delete this record'}
        aria-label="Delete"
        className={delCls}
      >
        Delete
      </button>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 bg-black/50 z-[100] p-4 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white max-w-md w-full rounded-xl p-6 space-y-4">
        <h3 className="text-xl font-bold text-[#17385b]">{title}</h3>
        <div className="text-sm text-[#33413a] break-words space-y-2">{message}</div>
        <div className="flex flex-wrap gap-3 justify-end">
          <button type="button" onClick={onCancel} disabled={busy} className="border border-[#CBCFB9] rounded-lg px-4 py-3 min-h-[44px] font-semibold">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className="bg-red-700 text-white rounded-lg px-4 py-3 min-h-[44px] font-semibold">
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

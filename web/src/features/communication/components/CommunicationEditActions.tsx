import { DialogClose } from '@/shared/ui';

export function CommunicationEditActions({
  saving,
  error,
}: {
  saving: boolean;
  error: string;
}) {
  return (
    <>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog__actions">
        <DialogClose disabled={saving}>取消</DialogClose>
        <button type="submit" className="primary" disabled={saving}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </div>
    </>
  );
}

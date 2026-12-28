/** 從電腦選一個設定檔。 */
export function TemplateFileButton({
  label,
  onPick,
}: {
  label: string;
  onPick: (file: File) => void;
}) {
  return (
    <label className="file-button">
      {label}
      <input
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked) onPick(picked);
        }}
      />
    </label>
  );
}

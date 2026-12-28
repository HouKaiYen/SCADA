import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import './page-save.css';

type Action = {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
};

type PageSaveProps = {
  /** 有未儲存的變更 */
  dirty: boolean;
  saving?: boolean;
  /** 不能儲存的原因，例如「還有 2 個問題待處理。」 */
  blocked?: string | false;
  /** 沒有變更時的說明，例如「已儲存。」 */
  status?: string;
  /** 儲存失敗的原因 */
  error?: string;
  /** 預設「儲存」；只有草稿等意義不同時才改名 */
  label?: string;
  /** 省略時送出所在的表單 */
  onSave?: () => unknown;
  /** 清單中的小表單：欄位旁也顯示一顆送出表單的「儲存」 */
  beside?: boolean;
  /** 放棄這一區的變更 */
  onRevert?: () => void;
  /** 儲存以外的主要動作，例如發布 */
  action?: Action;
};

type Entry = PageSaveProps & {
  readonly locked: boolean;
  readonly save: () => unknown;
};

const none: readonly Entry[] = [];

function createStore() {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let snapshot = none;
  const publish = () => {
    snapshot = [...entries.values()];
    for (const listener of listeners) listener();
  };
  return {
    set(id: string, entry: Entry) {
      entries.set(id, entry);
      publish();
    },
    remove(id: string) {
      entries.delete(id);
      publish();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    read: () => snapshot,
  };
}

const StoreContext = createContext<ReturnType<typeof createStore> | null>(null);
const LockContext = createContext(false);

/** 包住頁首與內容：內容用 PageSave 登記，頁首用 PageSaveBar 顯示同一組儲存鈕。 */
export function PageSaveProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);
  return (
    <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
  );
}

/** 他人正在編輯時擋住範圍內的儲存；按鈕在頁首，不受內容區的 inert 影響。 */
export function PageSaveLock({
  locked,
  children,
}: {
  locked: boolean;
  children: ReactNode;
}) {
  return <LockContext.Provider value={locked}>{children}</LockContext.Provider>;
}

/** 固定在頁首右側的儲存列；同一頁有多個區塊時，一次儲存所有變更。 */
export function PageSaveBar() {
  const store = useContext(StoreContext);
  const entries = useSyncExternalStore(
    store?.subscribe ?? (() => () => {}),
    store?.read ?? (() => none),
  );
  return entries.length > 0 ? <SaveControls entries={entries} /> : null;
}

/** 送出按鈕所在的表單，與直接按送出相同，會先檢查必填欄位。 */
function submitForm(id: string) {
  const button = document.getElementById(id) as HTMLButtonElement | null;
  button?.form?.requestSubmit(button);
}

/**
 * 登記這一區的儲存。按鈕顯示在頁首右側，捲動時仍看得到；
 * 不在工作區版型內（例如單獨使用組件）時就地顯示。
 */
export function PageSave(props: PageSaveProps) {
  const store = useContext(StoreContext);
  const locked = useContext(LockContext);
  const id = useId();
  const { onSave, beside } = props;
  const entry: Entry = {
    ...props,
    locked,
    save: onSave ?? (() => submitForm(id)),
  };

  // 每次畫面更新都登記，儲存時才會用到最新的內容
  useEffect(() => {
    store?.set(id, entry);
  });
  useEffect(() => () => store?.remove(id), [store, id]);

  return (
    <>
      {/* 留在表單內，按 Enter 仍可送出 */}
      {!onSave &&
        (beside && store ? (
          <button id={id} className="primary" disabled={!canSave(entry)}>
            儲存
          </button>
        ) : (
          <button
            id={id}
            className="page-save__submit"
            tabIndex={-1}
            aria-hidden="true"
            disabled={!canSave(entry)}
          />
        ))}
      {!store && <SaveControls entries={[entry]} />}
    </>
  );
}

const canSave = ({ dirty, saving, blocked, locked }: Entry) =>
  dirty && !saving && !blocked && !locked;

const messageOf = ({ dirty, blocked, status }: Entry) =>
  dirty ? blocked || '有未儲存的變更。' : status;

function SaveControls({ entries }: { entries: readonly Entry[] }) {
  const [running, setRunning] = useState(false);
  const saving = running || entries.some((entry) => entry.saving);
  const error = entries.find((entry) => entry.error)?.error;
  const shown =
    entries.find((entry) => entry.dirty && entry.blocked) ??
    entries.find((entry) => entry.dirty) ??
    entries.find((entry) => entry.status);
  const reverts = entries.filter((entry) => entry.onRevert);
  const label = (entries.length === 1 && entries[0].label) || '儲存';

  // 依序儲存：前一區完成（包含確認視窗）才存下一區
  async function saveAll() {
    try {
      for (const entry of entries.filter(canSave)) {
        const result = entry.save();
        if (!(result instanceof Promise)) continue;
        setRunning(true);
        await result;
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="page-save" role="group" aria-label="儲存變更">
      {error ? (
        <span className="page-save__error" role="alert" title={error}>
          {error}
        </span>
      ) : (
        <output className="page-save__status" aria-live="polite">
          {shown && messageOf(shown)}
        </output>
      )}
      {reverts.length > 0 && (
        <button
          type="button"
          disabled={
            saving || !reverts.some(({ dirty, locked }) => dirty && !locked)
          }
          onClick={() => {
            for (const { dirty, locked, onRevert } of reverts)
              if (dirty && !locked) onRevert?.();
          }}
        >
          還原
        </button>
      )}
      <button
        type="button"
        className="primary"
        disabled={saving || !entries.some(canSave)}
        onClick={() => void saveAll()}
      >
        {saving ? '儲存中…' : label}
      </button>
      {entries.map(
        ({ action, locked }) =>
          action && (
            <button
              key={action.label}
              type="button"
              className="primary"
              disabled={saving || locked || action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ),
      )}
    </div>
  );
}

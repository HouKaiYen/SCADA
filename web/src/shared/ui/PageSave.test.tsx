// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  PageSave,
  PageSaveBar,
  PageSaveLock,
  PageSaveProvider,
} from './PageSave';

afterEach(cleanup);

/** 與工作區相同：儲存列在頁首，內容在下方。 */
function Page({ children }: { children: React.ReactNode }) {
  return (
    <PageSaveProvider>
      <header>
        <PageSaveBar />
      </header>
      <main>{children}</main>
    </PageSaveProvider>
  );
}

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name });
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });
const saveButton = () => button('儲存');

it('沒有可儲存的內容時頁首不出現儲存鈕', () => {
  render(<Page>只能查看</Page>);
  expect(screen.queryByRole('button')).toBeNull();
});

it('儲存鈕顯示在頁首，有變更才可以按', async () => {
  const save = vi.fn();
  const { rerender } = render(
    <Page>
      <PageSave dirty={false} status="已儲存。" onSave={save} />
    </Page>,
  );
  expect(screen.getByRole('banner').contains(saveButton())).toBe(true);
  expect(saveButton().disabled).toBe(true);
  expect(screen.getByText('已儲存。')).toBeTruthy();

  rerender(
    <Page>
      <PageSave dirty onSave={save} />
    </Page>,
  );
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();
  await click(saveButton());
  expect(save).toHaveBeenCalledOnce();
});

it('沒有指定儲存方式時送出所在的表單，並先檢查必填欄位', async () => {
  const submit = vi.fn();
  function Form() {
    const [name, setName] = useState('');
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(name);
        }}
      >
        <input
          aria-label="名稱"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <PageSave dirty />
      </form>
    );
  }
  render(
    <Page>
      <Form />
    </Page>,
  );
  await click(saveButton());
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('名稱'), {
    target: { value: '一樓' },
  });
  await click(saveButton());
  expect(submit).toHaveBeenCalledExactlyOnceWith('一樓');
});

it('同一頁有多個區塊時，一次依序儲存有變更的區塊', async () => {
  const calls: string[] = [];
  let finish = () => {};
  const first = () => {
    calls.push('期限');
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  render(
    <Page>
      <PageSave dirty onSave={first} />
      <PageSave dirty={false} onSave={() => void calls.push('沒有變更')} />
      <PageSave dirty onSave={() => void calls.push('點位')} />
      <PageSave
        dirty
        blocked="請先修正錯誤。"
        onSave={() => void calls.push('有錯誤')}
      />
    </Page>,
  );
  await click(saveButton());
  expect(calls).toEqual(['期限']);
  await act(async () => finish());
  await waitFor(() => expect(calls).toEqual(['期限', '點位']));
});

it('有錯誤不能儲存時說明原因，儲存失敗時顯示失敗原因', () => {
  const { rerender } = render(
    <Page>
      <PageSave dirty blocked="還有 2 個問題。" onSave={vi.fn()} />
    </Page>,
  );
  expect(saveButton().disabled).toBe(true);
  expect(screen.getByText('還有 2 個問題。')).toBeTruthy();
  rerender(
    <Page>
      <PageSave dirty error="連線失敗" onSave={vi.fn()} />
    </Page>,
  );
  expect(screen.getByRole('alert').textContent).toBe('連線失敗');
  expect(saveButton().disabled).toBe(false);
});

it('儲存中不能重複按', () => {
  render(
    <Page>
      <PageSave dirty saving onSave={vi.fn()} />
    </Page>,
  );
  expect(button('儲存中…').disabled).toBe(true);
});

it('他人編輯而鎖住時不能儲存、還原或發布', () => {
  render(
    <Page>
      <PageSaveLock locked>
        <PageSave
          dirty
          onSave={vi.fn()}
          onRevert={vi.fn()}
          action={{ label: '發布', onClick: vi.fn() }}
        />
      </PageSaveLock>
    </Page>,
  );
  for (const name of ['儲存', '還原', '發布'])
    expect(button(name).disabled).toBe(true);
});

it('還原只放棄有變更的區塊', async () => {
  const revert = vi.fn();
  const untouched = vi.fn();
  render(
    <Page>
      <PageSave dirty onSave={vi.fn()} onRevert={revert} />
      <PageSave dirty={false} onSave={vi.fn()} onRevert={untouched} />
    </Page>,
  );
  await click(button('還原'));
  expect(revert).toHaveBeenCalledOnce();
  expect(untouched).not.toHaveBeenCalled();
});

it('草稿可改名，沒有變更時仍可發布', async () => {
  const publish = vi.fn();
  render(
    <Page>
      <PageSave
        dirty={false}
        label="儲存草稿"
        onSave={vi.fn()}
        action={{ label: '發布', onClick: publish }}
      />
    </Page>,
  );
  expect(button('儲存草稿').disabled).toBe(true);
  await click(button('發布'));
  expect(publish).toHaveBeenCalledOnce();
});

it('離開頁面後頁首的儲存鈕消失', () => {
  const { rerender } = render(
    <Page>
      <PageSave dirty onSave={vi.fn()} />
    </Page>,
  );
  rerender(<Page>其他頁面</Page>);
  expect(screen.queryByRole('button')).toBeNull();
});

it('小表單可在欄位旁再放一顆儲存，與頁首的作用相同', async () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <Page>
      <form onSubmit={submit}>
        <PageSave dirty beside />
      </form>
    </Page>,
  );
  const header = within(screen.getByRole('banner'));
  const content = within(screen.getByRole('main'));

  await click(content.getByRole('button', { name: '儲存' }));
  expect(submit).toHaveBeenCalledTimes(1);
  await click(header.getByRole('button', { name: '儲存' }));
  expect(submit).toHaveBeenCalledTimes(2);
});

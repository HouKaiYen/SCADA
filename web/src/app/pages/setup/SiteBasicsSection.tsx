import { PageSave } from '@/shared/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { saveSiteName, siteQuery } from '@/features/site';
import './site-basics.css';

/** 案場名稱，立即儲存。這一區在整頁的表單內，Enter 只儲存名稱，不送出整份案場配置。 */
export function SiteBasicsSection({ name: saved }: { name: string }) {
  const client = useQueryClient();
  const [name, setName] = useState(saved);
  const save = useMutation({
    mutationFn: saveSiteName,
    onSuccess: (_, value) =>
      client.setQueryData(
        siteQuery.queryKey,
        (site) => site && { ...site, name: value },
      ),
  });
  // 失敗原因顯示在頁首的儲存列
  const submit = () => save.mutateAsync(name.trim()).catch(() => undefined);
  return (
    <section className="wide panel site-basics">
      <h2>案場名稱</h2>
      <div className="site-basics__row">
        <label>
          案場名稱
          <input
            value={name}
            maxLength={50}
            placeholder="未設定"
            onChange={(event) => {
              setName(event.target.value);
              save.reset();
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              void submit();
            }}
          />
        </label>
        <PageSave
          dirty={name.trim() !== saved}
          saving={save.isPending}
          status={save.isSuccess ? '名稱已儲存' : ''}
          error={save.error?.message}
          onSave={submit}
        />
      </div>
    </section>
  );
}

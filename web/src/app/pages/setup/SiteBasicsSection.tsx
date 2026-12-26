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
  const submit = () => save.mutate(name.trim());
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
              submit();
            }}
          />
        </label>
        <button type="button" disabled={save.isPending} onClick={submit}>
          儲存名稱
        </button>
        <output aria-live="polite">
          {save.isSuccess ? '名稱已儲存' : (save.error?.message ?? '')}
        </output>
      </div>
    </section>
  );
}

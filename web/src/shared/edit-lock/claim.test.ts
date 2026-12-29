// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { watchClaim, type ClaimResult } from './claim';

it('登記還在送出時就離開，取得後立即釋放，不佔住別人', async () => {
  let answer: (result: ClaimResult) => void = () => undefined;
  const release = vi.fn(() => Promise.resolve());
  const states: string[] = [];
  const { stop } = watchClaim(
    {
      claim: () => new Promise<ClaimResult>((resolve) => (answer = resolve)),
      release,
    },
    (state) => states.push(state.status),
  );
  stop();
  expect(release).not.toHaveBeenCalled();
  answer({ held: true });
  await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
  expect(states).toEqual([]);
});

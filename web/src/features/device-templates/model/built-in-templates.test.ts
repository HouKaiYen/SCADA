import { expect, it } from 'vitest';
import { builtInTemplates } from './built-in-templates';

it('內建設定檔的浮點點位不設小數位：設備回傳的已是實際值，再換算會差十倍', () => {
  const floats = builtInTemplates.flatMap((template) =>
    template.points.filter((point) => point.format?.startsWith('float')),
  );
  expect(floats.length).toBeGreaterThan(0);
  for (const point of floats)
    expect([point.name, point.decimals ?? 0]).toEqual([point.name, 0]);
});

import { expect, it } from 'vitest';
import { sampleTemplates } from './device-file-samples';

it('範例的浮點點位不設小數位：設備回傳的已是實際值，再換算會差十倍', () => {
  const floats = sampleTemplates.flatMap((template) =>
    template.points.filter((point) => point.format?.startsWith('float')),
  );
  expect(floats.length).toBeGreaterThan(0);
  for (const point of floats)
    expect([point.name, point.decimals ?? 0]).toEqual([point.name, 0]);
});

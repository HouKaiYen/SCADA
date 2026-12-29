/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const srcDir = fileURLToPath(new URL('../../', import.meta.url));
const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' }).map(
  (path) => path.replaceAll('\\', '/'),
);
const read = (path: string) => readFileSync(join(srcDir, path), 'utf8');
const areaOf = (path: string) =>
  /^(features\/[^/]+|app|shared)/.exec(path)?.[1] ?? path;

function collect(paths: string[], names: (text: string) => string[]) {
  const areas = new Map<string, Set<string>>();
  for (const path of paths)
    for (const name of names(read(path)))
      areas.set(name, (areas.get(name) ?? new Set()).add(areaOf(path)));
  return areas;
}

/** 選擇器只有單一 class（可帶狀態）才算定義該樣式，`.頁面 .class` 只是該頁的調整。 */
const defined = collect(
  files.filter((path) => path.endsWith('.css')),
  (text) =>
    [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)]
      .flatMap((match) => match[1].split(','))
      .flatMap(
        (selector) =>
          /^\s*\.([a-z][\w-]*)(?:[:[][^\s]*)?\s*$/i.exec(selector)?.[1] ?? [],
      ),
);
const used = collect(
  files.filter((path) => /(?<!\.test)\.tsx$/.test(path)),
  (text) =>
    [...text.matchAll(/className="([^"]*)"/g)].flatMap((match) =>
      match[1].split(/\s+/),
    ),
);
const isFeature = (area: string) => area.startsWith('features/');

it('同一個樣式名稱只由一個功能定義', () => {
  const duplicated = [...defined].filter(
    ([, areas]) => [...areas].filter(isFeature).length > 1,
  );
  expect(duplicated.map(([name, areas]) => [name, ...areas])).toEqual([]);
});

it('三個以上功能使用的樣式定義在 shared/styles', () => {
  const misplaced = [...defined].filter(
    ([name, areas]) =>
      [...areas].every(isFeature) &&
      [...(used.get(name) ?? [])].filter((area) => !areas.has(area)).length > 2,
  );
  expect(misplaced.map(([name]) => name).sort()).toEqual([]);
});

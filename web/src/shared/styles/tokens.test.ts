/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const srcDir = fileURLToPath(new URL('../../', import.meta.url));
const tokensFile = 'shared/styles/tokens.css';

// var() 無法使用的寫死顏色（url() 內的 data URI、@media 條件），格式為「檔案: 顏色」
const exceptions: string[] = [];

const colorPattern =
  /#[0-9a-f]{3,8}(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\)|(?<![\w-])(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|silver)(?![\w(-])/gi;

const sheets = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .filter((path) => path.endsWith('.css'))
  .map((path) => ({
    name: relative(srcDir, join(srcDir, path)).replaceAll('\\', '/'),
    text: readFileSync(join(srcDir, path), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    ),
  }));

// 只取宣告值，避免把選擇器（例如 #id、[data-tone='red']）當成顏色
const declarationValues = (css: string) =>
  [...css.matchAll(/(?<=[{;]\s*)[\w-]+\s*:([^{};]*)(?=[;}])/g)].map(
    (match) => match[1],
  );

describe('設計變數', () => {
  it('tokens.css 以外的樣式不寫死顏色', () => {
    const found = sheets
      .filter((sheet) => sheet.name !== tokensFile)
      .flatMap((sheet) =>
        declarationValues(sheet.text).flatMap((value) =>
          (value.match(colorPattern) ?? []).map(
            (color) => `${sheet.name}: ${color}`,
          ),
        ),
      )
      .filter((entry) => !exceptions.includes(entry));

    expect(found).toEqual([]);
  });

  it('用到的 var(--x) 都有定義', () => {
    // 版面尺寸類的變數由組件以 inline style 設定，也算有定義
    const fromComponents = readdirSync(srcDir, {
      recursive: true,
      encoding: 'utf8',
    })
      .filter((path) => path.endsWith('.tsx'))
      .flatMap((path) => [
        ...readFileSync(join(srcDir, path), 'utf8').matchAll(/'(--[\w-]+)'/g),
      ]);
    const defined = new Set([
      ...fromComponents.map((match) => match[1]),
      ...sheets.flatMap((sheet) =>
        [...sheet.text.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]),
      ),
    ]);
    const missing = sheets.flatMap((sheet) =>
      [...sheet.text.matchAll(/var\(\s*(--[\w-]+)/g)]
        .filter((match) => !defined.has(match[1]))
        .map((match) => `${sheet.name}: ${match[1]}`),
    );

    expect(missing).toEqual([]);
  });
});

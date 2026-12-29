import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';

/**
 * 載入時就要執行的程式（例如註冊圖表元件）若自己沒有匯出內容、只轉出別人的，須列在 package.json 的
 * sideEffects，否則正式打包會整份移除，開發模式卻一切正常。
 */
function isDroppedWhenBuilt(file: string) {
  const { statements } = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const runsOnLoad = statements.some(
    (statement) =>
      ts.isExpressionStatement(statement) ||
      ts.isIfStatement(statement) ||
      ts.isForOfStatement(statement),
  );
  const exportsOwn = statements.some(
    (statement) =>
      ts.canHaveModifiers(statement) &&
      ts
        .getModifiers(statement)
        ?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword),
  );
  return runsOnLoad && !exportsOwn;
}

it('只在載入時執行的程式都列在 sideEffects，不會被正式打包移除', () => {
  const { sideEffects } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    sideEffects: string[];
  };
  const found = globSync('src/**/*.{ts,tsx}')
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !/\.test\.tsx?$|\/shared\/test\//.test(file))
    .filter(isDroppedWhenBuilt)
    .map((file) => `./${file}`);

  expect(found).toContain('./src/shared/charts/echarts-setup.ts');
  expect(found.filter((file) => !sideEffects.includes(file))).toEqual([]);
});

import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import checkFile from 'eslint-plugin-check-file';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// 規則依據：docs/development/code-organization.md「公開入口與依賴方向」「命名」

/** 功能分層：只能引用比自己低的層，同層不互相引用。新增功能時在此登記。 */
const featureLayers = {
  auth: 1,
  subsystems: 1,
  site: 2,
  communication: 2,
  'record-export': 2,
  equipment: 3,
  alarms: 4,
  'virtual-buttons': 4,
  graphics: 5,
  cameras: 5,
  energy: 5,
  'control-targets': 5,
  reliability: 5,
  accounts: 5,
  licensing: 5,
  'config-versions': 5,
  lighting: 6,
  surveillance: 6,
  intercom: 6,
  elevator: 6,
  schedules: 6,
  automation: 6,
  'device-templates': 6,
  'point-table': 6,
  'alarm-location': 7,
  'control-history': 7,
  'control-usage': 7,
  'operation-log': 7,
  'point-board': 8,
  reports: 8,
};

const toPattern = (names) =>
  names.length === 1 ? names[0] : `@(${names.join('|')})`;
const lowerLayerFeatures = (layer) =>
  Object.keys(featureLayers).filter((name) => featureLayers[name] < layer);

const entry = { fileInternalPath: 'index.ts' };

const dependencyPolicies = [
  // 入口與 app 組合所有功能與共用元件群，只經公開入口；app 內部互相引用不限（見最後一條）
  {
    from: { element: { type: 'app' } },
    allow: { to: { element: { type: '@(feature|shared)', ...entry } } },
  },
  // 全站樣式（shared/styles）由 app 直接載入
  {
    from: { element: { type: 'app' } },
    allow: {
      to: { element: { type: 'shared', captured: { group: 'styles' } } },
    },
  },
  {
    from: { file: { categories: 'entry' } },
    allow: {
      to: [
        { element: { type: 'app' } },
        { element: { type: '@(feature|shared)', ...entry } },
      ],
    },
  },
  // 共用元件群之間只經公開入口
  {
    from: { element: { type: 'shared' } },
    allow: { to: { element: { type: 'shared', ...entry } } },
  },
  // 功能可用任何共用元件群，只經公開入口
  {
    from: { element: { type: 'feature' } },
    allow: { to: { element: { type: 'shared', ...entry } } },
  },
  // 功能只引用較低層功能的公開入口
  ...Object.keys(featureLayers)
    .map((name) => {
      const lower = lowerLayerFeatures(featureLayers[name]);
      return {
        from: { element: { type: 'feature', captured: { feature: name } } },
        allow: lower.length
          ? {
              to: {
                element: {
                  type: 'feature',
                  captured: { feature: toPattern(lower) },
                  ...entry,
                },
              },
            }
          : undefined,
      };
    })
    .filter((policy) => policy.allow),
  // 跨功能或元件群一律用 @/ 別名，不用相對路徑
  {
    disallow: {
      dependency: { source: '../**' },
    },
    message: '跨功能或元件群的引用請改用 @/ 路徑別名',
  },
  // 功能或元件群內部互相引用不限（含相對路徑）；規則以最後符合的政策為準，故放在最後
  { allow: { dependency: { relationship: { to: 'internal' } } } },
];

export default tseslint.config(
  // schema.d.ts 由 npm run api:types 依後端 OpenAPI 文件產生，不手動修改
  { ignores: ['dist', 'node_modules', 'src/shared/api/schema.d.ts'] },
  {
    files: ['src/**/*.tsx', 'src/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    plugins: {
      'react-hooks': reactHooks,
      boundaries: boundaries,
      'import-x': importX,
      'check-file': checkFile,
    },
    settings: {
      // import-x 解析 .ts 依賴需要對應的 parser 與副檔名設定
      'import-x/extensions':
        importX.flatConfigs.typescript.settings['import-x/extensions'],
      'import-x/parsers':
        importX.flatConfigs.typescript.settings['import-x/parsers'],
      'import-x/resolver-next': [createTypeScriptImportResolver()],
      // boundaries 經 eslint-module-utils 解析 import，需用舊式設定才能認得 @/ 與 .ts
      'import/resolver': { typescript: true },
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app' },
        { type: 'shared', pattern: 'src/shared/*', capture: ['group'] },
        { type: 'feature', pattern: 'src/features/*', capture: ['feature'] },
      ],
      'boundaries/files': [{ pattern: 'src/main.tsx', category: 'entry' }],
      'boundaries/include': ['src/**/*'],
      'boundaries/ignore': ['src/vite-env.d.ts'],
    },
    rules: {
      ...reactHooks.configs.recommended.rules,

      // 依賴方向與公開入口
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message:
            '不允許從 {{from.element.type}} {{from.element.captured.feature}}{{from.element.captured.group}} 引用 {{to.element.type}} {{to.element.captured.feature}}{{to.element.captured.group}} 的 {{to.element.fileInternalPath}}：只能引用較低層功能的 index.ts（見 docs/development/code-organization.md）',
          policies: dependencyPolicies,
        },
      ],
      'boundaries/no-unknown-files': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(\\.\\./){2,}',
              message: '不寫兩層以上的 ../../，跨資料夾請用 @/ 路徑別名',
            },
          ],
        },
      ],
      // 只檢查執行期循環；僅 import type 的循環由 npm run check:cycles（madge，CI 執行）檢查
      'import-x/no-cycle': 'error',
      'import-x/no-self-import': 'error',
      // 公開入口逐一具名匯出，不轉出整個模組
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExportAllDeclaration',
          message: '不寫 export *：在 index.ts 逐一具名匯出公開的名稱',
        },
        {
          selector:
            'JSXAttribute[name.name="type"][value.value=/^(date|month|week|time|datetime-local)$/]',
          message: '日期與時間一律使用 @/shared/date-fields 的欄位',
        },
      ],
      'import-x/no-useless-path-segments': 'error',

      // 檔名與資料夾名
      'check-file/folder-naming-convention': [
        'error',
        { 'src/**/': 'KEBAB_CASE' },
      ],
      'check-file/filename-naming-convention': [
        'error',
        {
          // 組件檔 PascalCase；入口、路由表、hook 等非組件的 .tsx 用 kebab-case
          'src/**/*.tsx':
            '@(+([A-Z])*([a-zA-Z0-9])|+([a-z0-9])*(-+([a-z0-9])))',
          'src/**/*.ts': 'KEBAB_CASE',
          'src/**/hooks/*.{ts,tsx}': 'use-+([a-z0-9])*(-+([a-z0-9]))',
        },
        { ignoreMiddleExtensions: true },
      ],
      // 組件後綴：整頁用 Page、頁內區塊用 Section，不再用 Step、Panel、View
      'check-file/filename-blocklist': [
        'error',
        {
          'src/**/*Step.tsx': '*Page.tsx',
          'src/**/*Panel.tsx': '*Section.tsx',
          'src/**/*View.tsx': '*Page.tsx 或 *Section.tsx',
        },
      ],

      // 識別字命名
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'function', format: ['camelCase', 'PascalCase'] },
        {
          selector: 'variable',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'parameter',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
      ],
    },
  },
  // 組件檔不超過 300 行；測試與純圖形資料除外
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.test.tsx', 'src/shared/ui/equipment-icon-shapes.tsx'],
    rules: { 'max-lines': ['error', 300] },
  },
  // 其他程式檔不超過 400 行，與後端相同；超過時按主題拆分
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts', 'src/shared/api/schema.d.ts'],
    rules: { 'max-lines': ['error', 400] },
  },
  // model/ 是純邏輯與型別：不引用 React（型別可用 import type），hook 放 hooks/use-*
  {
    files: ['src/features/*/model/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: ['react', 'react-dom'].map((name) => ({
            name,
            allowTypeImports: true,
            message:
              'model/ 不引用 React；hook 放在 hooks/use-*，組件放在 components/',
          })),
        },
      ],
    },
  },
);

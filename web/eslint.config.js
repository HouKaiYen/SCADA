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
  equipment: 3,
  graphics: 4,
  alarms: 4,
  cameras: 4,
  energy: 4,
  'control-targets': 4,
  reliability: 4,
  accounts: 4,
  licensing: 4,
  lighting: 5,
  surveillance: 5,
  intercom: 5,
  elevator: 5,
  schedules: 5,
  automation: 5,
  'device-templates': 5,
  'alarm-location': 6,
  'control-history': 6,
  'control-usage': 6,
  'operation-log': 6,
  'point-board': 7,
};

/**
 * 暫時例外：尚未改為新結構的功能與共用元件群，不檢查分層與公開入口。
 * 依 standardize-codebase-architecture 任務 3.x 搬完一個就移除一個；任務 3.8 清空。
 * `io`、`setup`、`device-files` 不在分層表，會在任務 3.3–3.6 拆解後刪除。
 */
const legacyFeatures = [
  'accounts',
  'alarm-location',
  'alarms',
  'auth',
  'automation',
  'communication',
  'control-history',
  'control-usage',
  'device-files',
  'elevator',
  'energy',
  'graphics',
  'intercom',
  'io',
  'licensing',
  'lighting',
  'operation-log',
  'point-board',
  'reliability',
  'schedules',
  'setup',
  'site',
  'subsystems',
  'surveillance',
];
const legacySharedGroups = ['charts', 'floor-plan', 'ordering', 'styles', 'ui'];

const toPattern = (names) =>
  names.length === 1 ? names[0] : `@(${names.join('|')})`;
const lowerLayerFeatures = (layer) =>
  Object.keys(featureLayers).filter((name) => featureLayers[name] < layer);
const migratedFeatures = Object.keys(featureLayers).filter(
  (name) => !legacyFeatures.includes(name),
);

const entry = { fileInternalPath: 'index.ts' };
const legacyTargets = [
  { type: 'feature', captured: { feature: toPattern(legacyFeatures) } },
  { type: 'shared', captured: { group: toPattern(legacySharedGroups) } },
];

const dependencyPolicies = [
  // 入口與 app 組合所有功能
  {
    from: { element: { type: 'app' } },
    allow: { to: { element: { type: '*' } } },
  },
  {
    from: { file: { categories: 'entry' } },
    allow: { to: { element: { type: '*' } } },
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
  // 已遷移的功能：只引用較低層功能的公開入口
  ...migratedFeatures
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
  // 暫時例外：未遷移的功能可引用任何功能與共用元件群（不可引用 app）
  {
    from: {
      element: {
        type: 'feature',
        captured: { feature: toPattern(legacyFeatures) },
      },
    },
    allow: { to: { element: [{ type: 'feature' }, { type: 'shared' }] } },
  },
  // 暫時例外：未遷移的對象還沒有 index.ts，可引用內部檔案（分層仍依上方規則）
  ...migratedFeatures.map((name) => {
    const lower = lowerLayerFeatures(featureLayers[name]).filter((target) =>
      legacyFeatures.includes(target),
    );
    return {
      from: { element: { type: 'feature', captured: { feature: name } } },
      allow: {
        to: {
          element: [
            ...(lower.length
              ? [{ type: 'feature', captured: { feature: toPattern(lower) } }]
              : []),
            legacyTargets[1],
          ],
        },
      },
    };
  }),
  {
    from: { element: { type: 'shared' } },
    allow: { to: { element: legacyTargets[1] } },
  },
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
  { ignores: ['dist', 'node_modules'] },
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
      // 只檢查執行期循環；僅 import type 的循環由 madge --circular 檢查
      'import-x/no-cycle': 'error',
      'import-x/no-self-import': 'error',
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
);

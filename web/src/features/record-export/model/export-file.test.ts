import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportFileName, fileWriter } from './export-file';
import { exportSheet, type ExportSheet } from './table';

type Row = {
  readonly at: Date;
  readonly name: string;
  readonly value: number | null;
};

const rows: Row[] = [
  { at: new Date('2026-12-27T02:30:05Z'), name: '=1+1', value: -12.5 },
  { at: new Date('2026-12-26T16:00:00Z'), name: '冷氣,"A"\n室', value: null },
];
const temperature = exportSheet(
  '溫度',
  [
    { name: '時間', value: (row: Row) => row.at },
    { name: '名稱', value: (row) => row.name },
    { name: '數值（°C）', value: (row) => row.value },
  ],
  rows,
);
const summary: ExportSheet = {
  name: '摘要',
  headers: ['項目', '次數'],
  rows: [['+886', 3]],
};

const text = async (format: 'csv' | 'json', sheets: ExportSheet[]) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(
    await (await (await fileWriter(format))(sheets)).arrayBuffer(),
  );

describe('CSV', () => {
  it('UTF-8 含 BOM、CRLF，逗號、引號與換行正確跳脫，時間為畫面時區', async () => {
    expect(await text('csv', [temperature])).toBe(
      '\uFEFF時間,名稱,數值（°C）\r\n' +
        "2026-12-27 10:30:05,'=1+1,-12.5\r\n" +
        '2026-12-27 00:00:00,"冷氣,""A""\n室",\r\n',
    );
  });

  it('以 = + - @ 或定位、換行字元開頭的文字前加單引號，數字不受影響', async () => {
    const sheet: ExportSheet = {
      name: '公式',
      headers: ['文字', '數字'],
      rows: ['=a', '+a', '-a', '@a', '\t=a', 'a=b'].map((value) => [
        value,
        -1,
      ]),
    };
    expect((await text('csv', [sheet])).split('\r\n').slice(1, -1)).toEqual([
      "'=a,-1",
      "'+a,-1",
      "'-a,-1",
      "'@a,-1",
      "'\t=a,-1",
      'a=b,-1',
    ]);
  });

  it('多張工作表依序分段，各有名稱與欄名', async () => {
    expect(await text('csv', [summary, { ...summary, name: '明細' }])).toBe(
      "\uFEFF摘要\r\n項目,次數\r\n'+886,3\r\n\r\n明細\r\n項目,次數\r\n'+886,3\r\n",
    );
  });
});

describe('JSON', () => {
  it('以欄位名稱為鍵，時間為含時區的 ISO 8601，數字維持數字', async () => {
    expect(JSON.parse(await text('json', [temperature]))).toEqual([
      {
        時間: '2026-12-27T10:30:05.000+08:00',
        名稱: '=1+1',
        '數值（°C）': -12.5,
      },
      {
        時間: '2026-12-27T00:00:00.000+08:00',
        名稱: '冷氣,"A"\n室',
        '數值（°C）': null,
      },
    ]);
  });

  it('多張工作表依項目名稱分組', async () => {
    expect(
      JSON.parse(await text('json', [summary, { ...summary, name: '明細' }])),
    ).toEqual({
      摘要: [{ 項目: '+886', 次數: 3 }],
      明細: [{ 項目: '+886', 次數: 3 }],
    });
  });
});

describe('Excel', () => {
  const workbook = async (sheets: ExportSheet[]) => {
    const blob = await (await fileWriter('xlsx'))(sheets);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const read = (path: string) => strFromU8(files[path]!);
    return { files, read };
  };

  it('數字與時間用原型別儲存，時間呈現畫面時區，公式文字只是文字', async () => {
    const { read } = await workbook([temperature]);
    const sheet = read('xl/worksheets/sheet1.xml');
    expect(sheet).not.toContain('<f>');
    // 2026-12-27 10:30:05 的 Excel 序號
    const time = /<c r="A2"[^>]*><v>([\d.]+)<\/v>/.exec(sheet)?.[1];
    expect(Number(time)).toBeCloseTo(46383.4375578704, 6);
    expect(sheet).toMatch(/<c r="C2"[^>]*><v>-12\.5<\/v>/);
    expect(read('xl/sharedStrings.xml')).toContain('=1+1');
    expect(read('xl/styles.xml')).toContain('yyyy-mm-dd hh:mm:ss');
  });

  it('多張工作表各自命名，名稱中的禁用字元換掉且不重複', async () => {
    const { read, files } = await workbook([
      { ...summary, name: '用電/日報' },
      { ...summary, name: '用電?日報' },
    ]);
    const names = [
      ...read('xl/workbook.xml').matchAll(/<sheet [^>]*name="(.*?)"/g),
    ];
    expect(names.map((match) => match[1])).toEqual([
      '用電_日報',
      '用電_日報 (2)',
    ]);
    expect(files['xl/worksheets/sheet2.xml']).toBeDefined();
  });
});

it('檔名包含紀錄名稱與匯出時間', () => {
  expect(
    exportFileName('操作紀錄', new Date('2026-12-27T02:30:05Z'), 'xlsx'),
  ).toBe('操作紀錄_20261227-103005.xlsx');
});

it('同一工作表的欄名不可重複', () => {
  expect(() =>
    exportSheet(
      '重複',
      [
        { name: '值', value: () => 1 },
        { name: '值', value: () => 2 },
      ],
      [],
    ),
  ).toThrow();
});

import { crc32, inflateRawSync } from 'node:zlib';

/** 讀出 ZIP 的全部項目（名稱 → 內容）。 */
export function readZip(file) {
  const end = file.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const entries = new Map();
  let at = file.readUInt32LE(end + 16);
  for (let index = file.readUInt16LE(end + 10); index > 0; index--) {
    const [method, size] = [file.readUInt16LE(at + 10), file.readUInt32LE(at + 20)];
    const [name, extra, comment] = [28, 30, 32].map(offset => file.readUInt16LE(at + offset));
    const local = file.readUInt32LE(at + 42);
    const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    const data = file.subarray(start, start + size);
    entries.set(file.toString('utf8', at + 46, at + 46 + name), method === 0 ? Buffer.from(data) : inflateRawSync(data));
    at += 46 + name + extra + comment;
  }
  return entries;
}

/** 把項目（名稱 → 內容）寫成不壓縮的 ZIP。 */
export function writeZip(entries) {
  const files = [], directory = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const label = Buffer.from(name);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(0x800, 2);
    fields.writeUInt32LE(crc32(content), 10);
    fields.writeUInt32LE(content.length, 14);
    fields.writeUInt32LE(content.length, 18);
    fields.writeUInt16LE(label.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), fields, label, content);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields, tail, label);
    offset += 30 + label.length + content.length;
  }
  const listing = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(entries.size, 8);
  end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(listing.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, listing, end]);
}

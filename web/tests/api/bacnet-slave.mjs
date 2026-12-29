import { createSocket } from 'node:dgram';
import { once } from 'node:events';

const readProperty = 12;
const readPropertyMultiple = 14;
const writeProperty = 15;
const presentValue = 85;

/** 應用層標籤的值：real 為 4、列舉（binary）為 9、不帶號整數（multi-state）為 2。 */
function encode(type, value) {
  if (type <= 2) {
    const real = Buffer.alloc(5);
    real[0] = 0x44;
    real.writeFloatBE(value, 1);
    return real;
  }
  return Buffer.from([type <= 5 ? 0x91 : 0x21, value]);
}

/** 寫入值的標籤與內容；這裡只認得本系統會寫的四種。 */
function decode(body) {
  if (body[0] === 0x00) return { tag: 'null', value: null };
  if (body[0] === 0x44) return { tag: 'real', value: body.readFloatBE(1) };
  if (body[0] === 0x91) return { tag: 'enumerated', value: body[1] };
  if (body[0] === 0x21) return { tag: 'unsigned', value: body[1] };
  return { tag: `unknown-${body[0]}`, value: null };
}

/**
 * BACnet/IP 假設備：以 `values`（鍵為「物件類型:編號」）回應 ReadProperty，沒有的物件不回應。
 * WriteProperty 記在 `writes`（含值型別與優先權）；寫入非空值後讀得到該值，寫入 NULL 回到原本的值。
 * `fail(物件, 'error' | 'silent')` 讓該物件的讀取與寫入回錯誤或不回應。
 * `requests` 記錄收到的服務代碼，供確認沒有寫入。
 */
export async function startBacnetSlave(values) {
  const socket = createSocket('udp4');
  const requests = [];
  const writes = [];
  const failures = new Map();
  const own = { ...values };
  const send = (target, body) => {
    const header = Buffer.from([0x81, 0x0a, 0, 0]);
    header.writeUInt16BE(body.length + 6, 2);
    socket.send(
      Buffer.concat([header, Buffer.from([0x01, 0x00]), body]),
      target.port,
      target.address,
    );
  };
  /** 合併讀取：每個物件只讀 present-value；其中有不回應的物件時整筆不回應。 */
  const readMultiple = (apdu) => {
    const parts = [Buffer.from([0x30, apdu[2], readPropertyMultiple])];
    // 每個物件 9 位元組：物件編號 5、開啟標籤、屬性 2、關閉標籤
    for (let at = 4; at < apdu.length; at += 9) {
      const object = apdu.readUInt32BE(at + 1);
      const type = object >>> 22;
      const key = `${type}:${object & 0x3fffff}`;
      const failure = failures.get(key);
      if (failure === 'silent' || (!failure && values[key] === undefined))
        return null;
      parts.push(
        apdu.subarray(at, at + 5),
        Buffer.from([0x1e, 0x29, presentValue]),
        failure === 'error'
          ? Buffer.from([0x5e, 0x91, 0x02, 0x91, 0x20, 0x5f])
          : Buffer.concat([
              Buffer.from([0x4e]),
              encode(type, values[key]),
              Buffer.from([0x4f]),
            ]),
        Buffer.from([0x1f]),
      );
    }
    return Buffer.concat(parts);
  };
  socket.on('message', (message, sender) => {
    // BVLC 4 位元組、NPDU 2 位元組，其後為確認式請求
    const apdu = message.subarray(6);
    if (message[0] !== 0x81 || apdu[0] >> 4 !== 0) return;
    const service = apdu[3];
    requests.push(service);
    if (service === readPropertyMultiple) {
      const body = readMultiple(apdu);
      if (body) send(sender, body);
      return;
    }
    if (
      (service !== readProperty && service !== writeProperty) ||
      apdu[4] !== 0x0c ||
      apdu[10] !== presentValue
    )
      return;
    const object = apdu.readUInt32BE(5);
    const type = object >>> 22;
    const key = `${type}:${object & 0x3fffff}`;
    const reply = (body) => send(sender, body);
    if (service === writeProperty) {
      // 內容為開啟標籤 3、值、關閉標籤 3，最後是內容標籤 4 的優先權
      const end = apdu.lastIndexOf(0x3f);
      const written = decode(apdu.subarray(12, end));
      writes.push({
        object: key,
        ...written,
        priority: apdu[end + 1] === 0x49 ? apdu[end + 2] : null,
      });
      const failure = failures.get(key);
      if (failure === 'silent') return;
      if (failure === 'error') {
        // Error PDU：class property、code write-access-denied
        reply(
          Buffer.from([0x50, apdu[2], writeProperty, 0x91, 0x02, 0x91, 0x28]),
        );
        return;
      }
      values[key] = written.value ?? own[key];
      reply(Buffer.from([0x20, apdu[2], writeProperty]));
      return;
    }
    if (failures.get(key) === 'error') {
      reply(Buffer.from([0x50, apdu[2], readProperty, 0x91, 0x02, 0x91, 0x20]));
      return;
    }
    const value = values[key];
    if (value === undefined || failures.has(key)) return;
    reply(
      Buffer.concat([
        Buffer.from([0x30, apdu[2], readProperty]),
        apdu.subarray(4, 11),
        Buffer.from([0x3e]),
        encode(type, value),
        Buffer.from([0x3f]),
      ]),
    );
  });
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  return {
    port: socket.address().port,
    requests,
    writes,
    fail: (key, mode) =>
      mode ? failures.set(key, mode) : failures.delete(key),
    close: () => socket.close(),
  };
}

import { createSocket } from 'node:dgram';
import { once } from 'node:events';

const readProperty = 12;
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

/**
 * BACnet/IP 假設備：以 `values`（鍵為「物件類型:編號」）回應 ReadProperty，沒有的物件不回應。
 * `requests` 記錄收到的服務代碼，供確認沒有寫入。
 */
export async function startBacnetSlave(values) {
  const socket = createSocket('udp4');
  const requests = [];
  socket.on('message', (message, sender) => {
    // BVLC 4 位元組、NPDU 2 位元組，其後為確認式請求
    const apdu = message.subarray(6);
    if (message[0] !== 0x81 || apdu[0] >> 4 !== 0) return;
    requests.push(apdu[3]);
    if (apdu[3] !== readProperty || apdu[4] !== 0x0c || apdu[10] !== presentValue) return;
    const object = apdu.readUInt32BE(5);
    const type = object >>> 22;
    const value = values[`${type}:${object & 0x3fffff}`];
    if (value === undefined) return;
    const body = Buffer.concat([
      Buffer.from([0x01, 0x00, 0x30, apdu[2], readProperty]), apdu.subarray(4, 11),
      Buffer.from([0x3e]), encode(type, value), Buffer.from([0x3f]),
    ]);
    const header = Buffer.from([0x81, 0x0a, 0, 0]);
    header.writeUInt16BE(body.length + 4, 2);
    socket.send(Buffer.concat([header, body]), sender.port, sender.address);
  });
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  return { port: socket.address().port, requests, close: () => socket.close() };
}

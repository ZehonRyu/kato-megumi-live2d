/**
 * Minimal RFC 6455 frame codec for the /api/asr WebSocket bridge.
 * Handles client-masked frames, fragmentation, ping/pong and close without extra dependencies.
 */

const OPCODE_CONT = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

export function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

export function createFrameParser(onFrame) {
  let buffer = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];

  return function push(chunk) {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (buffer.length < offset + 2) return;
        len = buffer.readUInt16BE(offset);
        offset += 2;
      } else if (len === 127) {
        if (buffer.length < offset + 8) return;
        const big = buffer.readBigUInt64BE(offset);
        if (big > 2n * 1024n * 1024n) {
          buffer = Buffer.alloc(0);
          return;
        }
        len = Number(big);
        offset += 8;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + len) return;
      const mask = masked ? buffer.subarray(offset, offset + 4) : null;
      let payload = buffer.subarray(offset + maskLen, offset + maskLen + len);
      if (mask) {
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buffer = buffer.subarray(offset + maskLen + len);

      if (opcode === OPCODE_PING) {
        onFrame({ opcode: OPCODE_PING, payload });
        continue;
      }
      if (opcode === OPCODE_PONG || opcode === OPCODE_CLOSE) {
        onFrame({ opcode, payload });
        continue;
      }
      if (opcode === OPCODE_CONT) {
        if (!fragOpcode) continue;
        fragChunks.push(payload);
        if (!fin) continue;
        const full = Buffer.concat(fragChunks);
        const kind = fragOpcode;
        fragOpcode = 0;
        fragChunks = [];
        onFrame({ opcode: kind, payload: full });
        continue;
      }
      if (!fin) {
        fragOpcode = opcode;
        fragChunks = [payload];
        continue;
      }
      onFrame({ opcode, payload });
    }
  };
}

#!/usr/bin/env node
/**
 * Carkaroo Multi-Phone Remote Control & Offline Presentation Server
 * Zero external dependencies — Node.js built-in http + crypto + fs + os only.
 *
 * Run:
 *   node scripts/presentation_server.mjs
 *   node scripts/presentation_server.mjs --port 8077
 *
 * Serves:
 *   - Presentation Deck:   http://localhost:8077/
 *   - Phone Remote App:    http://<YOUR-LAN-IP>:8077/remote
 *   - Pairing Info JSON:   http://localhost:8077/api/info
 *   - Offline QR SVG:      http://localhost:8077/api/qr.svg?text=...
 *   - Multi-client WS Hub: ws://<YOUR-LAN-IP>:8077/ws?role=deck|remote&name=...
 */

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PRES_DIR = path.join(ROOT_DIR, "presentation");

// Parse CLI flags (--port 8077 --host 0.0.0.0)
const argv = process.argv.slice(2);
let PORT = 8077;
let HOST = "0.0.0.0";
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--port" && argv[i + 1]) PORT = parseInt(argv[++i], 10) || 8077;
  else if (argv[i] === "--host" && argv[i + 1]) HOST = argv[++i];
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ico": "image/x-icon",
};

const REMOTE_COLORS = ["#f6c21c", "#38bdf8", "#10b981", "#f472b6", "#a78bfa", "#fb923c"];

function getLanIps() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    for (const info of addrs) {
      if (info.family === "IPv4" && !info.internal) {
        ips.push({ ip: info.address, iface: name });
      }
    }
  }
  // Prefer typical Wi-Fi / hotspot subnets (192.168.x.x, 10.x.x.x, 172.16-31.x.x) ahead of virtual adapters
  const score = ({ ip, iface }) => {
    const low = iface.toLowerCase();
    let s = 0;
    if (low.includes("wi-fi") || low.includes("wifi") || low.includes("wlan")) s += 40;
    if (low.includes("virtual") || low.includes("vmware") || low.includes("vbox") || low.includes("wsl") || low.includes("vethernet") || low.includes("hyper-v")) s -= 50;
    if (ip.startsWith("192.168.")) s += 20;
    else if (ip.startsWith("10.")) s += 10;
    else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) s += 5;
    return s;
  };
  ips.sort((a, b) => score(b) - score(a));
  return ips.map((x) => x.ip);
}

// ============================================================================
// Pure Offline QR Code Generator (Byte Mode, ECC Level L, Versions 1..6)
// Zero external dependencies — generates standard scannable SVG QR codes.
// ============================================================================
const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrGfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

function qrRsGenPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = QR_GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= qrGfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function qrRsCompute(data, ecLen) {
  const gen = qrRsGenPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ res[0];
    for (let i = 0; i < ecLen - 1; i++) res[i] = res[i + 1];
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) res[i] ^= qrGfMul(gen[i + 1], factor);
    }
  }
  return res;
}

// Version specs for ECC-L (1 block for V1..V5, 2 blocks for V6)
const QR_VER_L = [
  null,
  { size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

function generateQrMatrix(text) {
  const bytes = Buffer.from(text, "utf8");
  let ver = 1;
  while (ver <= 6 && bytes.length + 2 > QR_VER_L[ver].dataBytes) ver++;
  if (ver > 6) throw new Error("QR payload too long for V6");
  const spec = QR_VER_L[ver];

  // Encode byte-mode bitstream
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    data[i] = v;
  }
  let padIdx = bits.length / 8;
  let padFlip = true;
  while (padIdx < spec.dataBytes) {
    data[padIdx++] = padFlip ? 0xec : 0x11;
    padFlip = !padFlip;
  }

  // Split into blocks, compute RS ECC, interleave
  const blockDataLen = Math.floor(spec.dataBytes / spec.blocks);
  const dBlocks = [];
  const eBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.subarray(b * blockDataLen, (b + 1) * blockDataLen);
    dBlocks.push(slice);
    eBlocks.push(qrRsCompute(slice, spec.ecPerBlock));
  }
  const finalBytes = [];
  for (let i = 0; i < blockDataLen; i++) for (let b = 0; b < spec.blocks; b++) finalBytes.push(dBlocks[b][i]);
  for (let i = 0; i < spec.ecPerBlock; i++) for (let b = 0; b < spec.blocks; b++) finalBytes.push(eBlocks[b][i]);

  const N = spec.size;
  const mod = Array.from({ length: N }, () => new Int8Array(N).fill(-1));
  const isFunc = Array.from({ length: N }, () => new Uint8Array(N));

  const setFunc = (r, c, val) => {
    if (r < 0 || r >= N || c < 0 || c >= N) return;
    mod[r][c] = val ? 1 : 0;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (tr, tc) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr, c = tc + dc;
        if (r < 0 || r >= N || c < 0 || c >= N) continue;
        const on =
          (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
          (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
        setFunc(r, c, on);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, N - 7);
  drawFinder(N - 7, 0);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  if (spec.align.length) {
    for (const ar of spec.align) {
      for (const ac of spec.align) {
        if (isFunc[ar][ac]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(ar + dr, ac + dc, on);
          }
        }
      }
    }
  }

  // Reserve format info cells + dark module
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setFunc(8, i, 0);
    if (!isFunc[i][8]) setFunc(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, N - 1 - i, 0);
    setFunc(N - 1 - i, 8, 0);
  }
  setFunc(N - 8, 8, 1);

  // Place data bits in upward/downward zigzag
  let bitIdx = 0;
  const totalBits = finalBytes.length * 8;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < N; step++) {
      const r = upward ? N - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        mod[r][c] = bit;
      }
    }
  }

  // Format bits (ECC L = 01, mask 0..7) with BCH(15,5) + mask 101010000010010
  const writeFormat = (grid, mask) => {
    const data5 = (0b01 << 3) | mask;
    let rem = data5 << 10;
    for (let i = 4; i >= 0; i--) {
      if ((rem >> (i + 10)) & 1) rem ^= 0x537 << i;
    }
    const fmt = ((data5 << 10) | rem) ^ 0x5412;
    const bitAt = (i) => (fmt >> i) & 1;
    // Around top-left finder
    for (let i = 0; i <= 5; i++) grid[8][i] = bitAt(14 - i);
    grid[8][7] = bitAt(8);
    grid[8][8] = bitAt(7);
    grid[7][8] = bitAt(6);
    for (let i = 9; i <= 14; i++) grid[14 - i][8] = bitAt(14 - i);
    // Bottom-left & top-right
    for (let i = 0; i < 7; i++) grid[N - 1 - i][8] = bitAt(i);
    for (let i = 0; i < 8; i++) grid[8][N - 8 + i] = bitAt(7 + i);
  };

  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  let bestGrid = null;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const g = mod.map((row) => Int8Array.from(row));
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!isFunc[r][c] && maskFn[m](r, c)) g[r][c] ^= 1;
      }
    }
    writeFormat(g, m);
    // Simple penalty score (runs + 2x2 blocks + balance)
    let pen = 0, dark = 0;
    for (let r = 0; r < N; r++) {
      let runR = 1, runC = 1;
      for (let c = 0; c < N; c++) {
        if (g[r][c]) dark++;
        if (c > 0) {
          if (g[r][c] === g[r][c - 1]) { runR++; if (runR === 5) pen += 3; else if (runR > 5) pen++; } else runR = 1;
          if (g[c][r] === g[c - 1][r]) { runC++; if (runC === 5) pen += 3; else if (runC > 5) pen++; } else runC = 1;
        }
        if (r < N - 1 && c < N - 1) {
          const s = g[r][c] + g[r][c + 1] + g[r + 1][c] + g[r + 1][c + 1];
          if (s === 0 || s === 4) pen += 3;
        }
      }
    }
    pen += Math.abs(Math.round((dark * 100) / (N * N)) - 50) * 2;
    if (pen < bestScore) { bestScore = pen; bestGrid = g; }
  }
  return bestGrid;
}

function qrToSvg(text) {
  const g = generateQrMatrix(text);
  const N = g.length;
  const quiet = 3;
  const total = N + quiet * 2;
  let d = "";
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (g[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${d}" fill="#090b10"/></svg>`;
}

// ============================================================================
// RFC 6455 Zero-Dependency WebSocket Helpers
// ============================================================================
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function wsSend(socket, text, { droppable = false } = {}) {
  if (!socket || socket.destroyed || !socket.writable) return false;
  if (droppable && socket.writableLength > 32768) return false;
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  try {
    socket.write(Buffer.concat([header, payload]));
    return true;
  } catch (_) {
    return false;
  }
}

function wsSendControl(socket, opcode, payload = Buffer.alloc(0)) {
  if (!socket || socket.destroyed || !socket.writable) return;
  const header = Buffer.from([0x80 | opcode, payload.length & 0x7f]);
  try {
    socket.write(Buffer.concat([header, payload]));
  } catch (_) {}
}

function attachWsDecoder(socket, onMessage, onClose) {
  let buf = Buffer.alloc(0);
  let fragOp = 0;
  let fragChunks = [];

  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const op = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }

      const need = offset + (masked ? 4 : 0) + len;
      if (buf.length < need) return;

      let maskKey = null;
      if (masked) {
        maskKey = buf.subarray(offset, offset + 4);
        offset += 4;
      }
      const payload = Buffer.from(buf.subarray(offset, offset + len));
      buf = buf.length === need ? Buffer.alloc(0) : buf.subarray(need);

      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
      }

      if (op === 0x8) {
        wsSendControl(socket, 0x8);
        socket.end();
        return;
      }
      if (op === 0x9) {
        wsSendControl(socket, 0xa, payload);
        continue;
      }
      if (op === 0xa) continue; // Pong

      if (op !== 0x0) {
        fragOp = op;
        fragChunks = [payload];
      } else {
        fragChunks.push(payload);
      }
      if (fin && fragOp === 0x1) {
        const msg = Buffer.concat(fragChunks).toString("utf8");
        fragOp = 0;
        fragChunks = [];
        onMessage(msg);
      }
    }
  });

  let closed = false;
  const handleClose = () => {
    if (closed) return;
    closed = true;
    onClose();
  };
  socket.on("close", handleClose);
  socket.on("end", handleClose);
  socket.on("error", handleClose);
}

// ============================================================================
// Multi-Laptop & Multi-Phone Sync Hub State
// ============================================================================
const decks = new Set(); // { id, name, color, socket }
const remotes = new Map(); // id -> { id, name, color, socket }
let nextClientNum = 1;
let nextDeckNum = 1;
let latestDeckState = null;

function listDecks() {
  return [...decks].map(({ id, name, color }) => ({ id, name, color }));
}

function listRemotes() {
  return [...remotes.values()].map(({ id, name, color }) => ({ id, name, color }));
}

function broadcastPresence(lastAction = null) {
  const payload = JSON.stringify({
    type: "presence",
    deckCount: decks.size,
    decks: listDecks(),
    remotes: listRemotes(),
    lastAction,
  });
  for (const d of decks) wsSend(d.socket, payload);
  for (const r of remotes.values()) wsSend(r.socket, payload);
}

function broadcastDeckState(stateObj) {
  latestDeckState = stateObj;
  const payload = JSON.stringify({ type: "deck_state", state: stateObj });
  for (const r of remotes.values()) wsSend(r.socket, payload);
}

function relayToDecks(msgObj, opts = {}) {
  const excludeId = opts.excludeId || null;
  const payload = JSON.stringify(msgObj);
  for (const d of decks) {
    if (excludeId && d.id === excludeId) continue;
    wsSend(d.socket, payload, opts);
  }
}

// ============================================================================
// Leading-Edge Zero-Wait Cursor Relay (0ms first-packet delay, 8ms coalesce)
// Fallback path when WebRTC P2P UDP DataChannel is not open.
// ============================================================================
const pendingCursorMoves = new Map(); // fromId -> coalesced item
let cursorFlushTimer = null;
let lastCursorFlushAt = 0;
const CURSOR_COALESCE_MS = 4;

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function flushCursorBatch() {
  if (cursorFlushTimer) {
    clearTimeout(cursorFlushTimer);
    cursorFlushTimer = null;
  }
  if (!pendingCursorMoves.size || !decks.size) {
    pendingCursorMoves.clear();
    return;
  }
  lastCursorFlushAt = Date.now();
  const items = [];
  let hasDeckSender = false;
  for (const item of pendingCursorMoves.values()) {
    if (item.isDeck) hasDeckSender = true;
    const out = {
      fromId: item.fromId,
      fromName: item.fromName,
      color: item.color,
      dt: Math.min(250, Math.max(0, Math.round(item.dt))),
      laser: item.laser,
    };
    if (typeof item.nx === "number" && typeof item.ny === "number") {
      out.nx = round4(item.nx);
      out.ny = round4(item.ny);
    } else {
      out.dx = round4(item.dx);
      out.dy = round4(item.dy);
    }
    if (item.seq !== undefined) out.seq = item.seq;
    if (item.end) out.end = true;
    items.push(out);
  }
  pendingCursorMoves.clear();

  const t = lastCursorFlushAt;
  if (!hasDeckSender) {
    relayToDecks({ type: "cursor_batch", t, items }, { droppable: true });
    return;
  }
  // When any laptop cursor is in the batch, filter out each deck's own cursor (zero echo!)
  for (const d of decks) {
    const filtered = items.filter((it) => it.fromId !== d.id);
    if (!filtered.length) continue;
    wsSend(d.socket, JSON.stringify({ type: "cursor_batch", t, items: filtered }), { droppable: true });
  }
}

function queueCursorMove(entry, msg, isDeck = false) {
  const prev = pendingCursorMoves.get(entry.id);
  const hasAbs = typeof msg.nx === "number" && Number.isFinite(msg.nx) && typeof msg.ny === "number" && Number.isFinite(msg.ny);
  const dx = typeof msg.dx === "number" && Number.isFinite(msg.dx) ? msg.dx : 0;
  const dy = typeof msg.dy === "number" && Number.isFinite(msg.dy) ? msg.dy : 0;
  const dt = typeof msg.dt === "number" && Number.isFinite(msg.dt) ? Math.max(0, Math.min(250, msg.dt)) : 0;
  if (prev) {
    prev.fromName = entry.name;
    prev.color = entry.color;
    prev.isDeck = prev.isDeck || isDeck;
    prev.dt += dt;
    if (hasAbs) {
      prev.nx = msg.nx;
      prev.ny = msg.ny;
      prev.dx = 0;
      prev.dy = 0;
    } else if (typeof prev.nx !== "number") {
      prev.dx += dx;
      prev.dy += dy;
    }
    if (typeof msg.laser === "boolean") prev.laser = msg.laser;
    if (msg.seq !== undefined) prev.seq = msg.seq;
    prev.end = Boolean(msg.end);
  } else {
    pendingCursorMoves.set(entry.id, {
      fromId: entry.id,
      fromName: entry.name,
      color: entry.color,
      isDeck,
      dx: hasAbs ? 0 : dx,
      dy: hasAbs ? 0 : dy,
      dt,
      nx: hasAbs ? msg.nx : undefined,
      ny: hasAbs ? msg.ny : undefined,
      laser: typeof msg.laser === "boolean" ? msg.laser : undefined,
      seq: msg.seq,
      end: Boolean(msg.end),
    });
  }
  // Leading-edge immediate flush (0ms wait!) if idle for >= 8ms; coalesce only bursts
  const elapsed = Date.now() - lastCursorFlushAt;
  if (elapsed >= CURSOR_COALESCE_MS) {
    flushCursorBatch();
  } else if (!cursorFlushTimer) {
    cursorFlushTimer = setTimeout(flushCursorBatch, CURSOR_COALESCE_MS - elapsed);
  }
}

function findClientSocketById(targetId) {
  if (!targetId) return null;
  const r = remotes.get(targetId);
  if (r) return r.socket;
  for (const d of decks) {
    if (d.id === targetId) return d.socket;
  }
  return null;
}

function relaySignal(entry, msg) {
  const target = findClientSocketById(msg.toId);
  if (!target) return;
  wsSend(
    target,
    JSON.stringify({
      type: msg.type,
      fromId: entry.id,
      fromName: entry.name,
      color: entry.color,
      sdp: msg.sdp,
      candidate: msg.candidate,
    })
  );
}

// Periodic keep-alive ping
setInterval(() => {
  for (const d of decks) wsSendControl(d.socket, 0x9);
  for (const r of remotes.values()) wsSendControl(r.socket, 0x9);
}, 20000).unref();

// ============================================================================
// HTTP Static + API Server
// ============================================================================
function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || "application/octet-stream";
    const noStore = ext === ".html" || ext === ".js" || ext === ".css" || ext === ".mjs";
    const baseHeaders = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      ...(noStore ? { "Cache-Control": "no-store" } : { "Cache-Control": "public, max-age=3600" }),
    };

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(parseInt(m[2], 10), stat.size - 1) : stat.size - 1;
        if (start <= end && start < stat.size) {
          res.writeHead(206, {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Content-Length": end - start + 1,
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, { ...baseHeaders, "Content-Length": stat.size });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/api/info") {
    const ips = getLanIps();
    const primaryIp = ips[0] || "127.0.0.1";
    const info = {
      port: PORT,
      ips,
      primaryUrl: `http://${primaryIp}:${PORT}/remote`,
      urls: ips.map((ip) => `http://${ip}:${PORT}/remote`),
      deckUrl: `http://${primaryIp}:${PORT}/`,
      deckUrls: ips.map((ip) => `http://${ip}:${PORT}/`),
      deckCount: decks.size,
      decks: listDecks(),
      remotes: listRemotes(),
    };
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(info));
    return;
  }

  if (pathname === "/api/qr.svg") {
    const ips = getLanIps();
    const fallbackUrl = `http://${ips[0] || "127.0.0.1"}:${PORT}/remote`;
    const text = (url.searchParams.get("text") || fallbackUrl).slice(0, 128);
    try {
      const svg = qrToSvg(text);
      res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" });
      res.end(svg);
    } catch (err) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(String(err));
    }
    return;
  }

  let rel = pathname;
  if (rel === "/" || rel === "") rel = "/index.html";
  else if (rel === "/remote" || rel === "/remote/") rel = "/remote.html";

  const safePath = path.resolve(PRES_DIR, "." + rel);
  if (!safePath.startsWith(PRES_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }
  serveStaticFile(req, res, safePath);
});

server.on("upgrade", (req, socket) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);

  const role = url.searchParams.get("role") === "remote" ? "remote" : "deck";
  const clientNum = nextClientNum++;
  const id = `${role}-${clientNum}`;

  if (role === "deck") {
    const deckNum = nextDeckNum++;
    const rawName = (url.searchParams.get("name") || "").trim().slice(0, 18);
    const name = rawName || `Laptop ${deckNum}`;
    const color = REMOTE_COLORS[(clientNum - 1) % REMOTE_COLORS.length];
    const entry = { id, name, color, socket };
    const hadOtherDecks = decks.size > 0;
    decks.add(entry);

    wsSend(
      socket,
      JSON.stringify({
        type: "welcome",
        id,
        role: "deck",
        name,
        color,
        deckCount: decks.size,
        decks: listDecks(),
        remotes: listRemotes(),
      })
    );
    // Catch up late-joining laptops to the live slide & state immediately
    if (hadOtherDecks && latestDeckState) {
      wsSend(socket, JSON.stringify({ type: "deck_sync", state: latestDeckState }));
    }
    broadcastPresence({ by: name, label: "connected" });

    attachWsDecoder(
      socket,
      (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch (_) { return; }
        if (msg.type === "deck_state" && msg.state) {
          broadcastDeckState(msg.state);
          return;
        }
        if (msg.type === "rtc_offer" || msg.type === "rtc_answer" || msg.type === "rtc_ice") {
          relaySignal(entry, msg);
          return;
        }
        if (msg.type === "ping") {
          wsSend(socket, JSON.stringify({ type: "pong", t: msg.t }));
          return;
        }
        if (msg.type === "rename") {
          const nextName = String(msg.name || "").trim().slice(0, 18);
          if (nextName) {
            entry.name = nextName;
            broadcastPresence({ by: entry.name, label: "renamed" });
          }
          return;
        }
        if (msg.type === "cursor_move") {
          queueCursorMove(entry, msg, true);
          return;
        }
        if (msg.type === "cursor_end") {
          queueCursorMove(entry, { ...msg, end: true }, true);
          return;
        }
        if (
          msg.type === "cmd" ||
          msg.type === "cursor_click" ||
          msg.type === "cursor_laser" ||
          msg.type === "cursor_hide" ||
          msg.type === "cursor_center"
        ) {
          if (pendingCursorMoves.has(id)) flushCursorBatch();
          relayToDecks(
            { ...msg, fromId: id, fromName: entry.name, color: entry.color },
            { excludeId: id }
          );
          if (msg.type === "cmd" && msg.label) {
            broadcastPresence({ by: entry.name, label: String(msg.label).slice(0, 32) });
          }
        }
      },
      () => {
        pendingCursorMoves.delete(id);
        decks.delete(entry);
        relayToDecks({ type: "cursor_remove", fromId: id }, { excludeId: id });
        broadcastPresence({ by: entry.name, label: "left" });
      }
    );
  } else {
    const rawName = (url.searchParams.get("name") || "").trim().slice(0, 18);
    const name = rawName || `Phone ${clientNum}`;
    const color = REMOTE_COLORS[(clientNum - 1) % REMOTE_COLORS.length];
    const entry = { id, name, color, socket };
    remotes.set(id, entry);

    wsSend(
      socket,
      JSON.stringify({
        type: "welcome",
        id,
        role: "remote",
        name,
        color,
        deckCount: decks.size,
        decks: listDecks(),
        remotes: listRemotes(),
      })
    );
    if (latestDeckState) {
      wsSend(socket, JSON.stringify({ type: "deck_state", state: latestDeckState }));
    }
    broadcastPresence({ by: name, label: "connected" });

    attachWsDecoder(
      socket,
      (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch (_) { return; }
        if (msg.type === "ping") {
          wsSend(socket, JSON.stringify({ type: "pong", t: msg.t }));
          return;
        }
        if (msg.type === "rtc_offer" || msg.type === "rtc_answer" || msg.type === "rtc_ice") {
          relaySignal(entry, msg);
          return;
        }
        if (msg.type === "rename") {
          const nextName = String(msg.name || "").trim().slice(0, 18);
          if (nextName) {
            entry.name = nextName;
            broadcastPresence({ by: entry.name, label: "renamed" });
          }
          return;
        }
        if (msg.type === "cursor_move") {
          queueCursorMove(entry, msg);
          return;
        }
        if (msg.type === "cursor_end") {
          queueCursorMove(entry, { ...msg, dx: msg.dx || 0, dy: msg.dy || 0, end: true });
          return;
        }
        if (
          msg.type === "cmd" ||
          msg.type === "cursor_click" ||
          msg.type === "cursor_laser" ||
          msg.type === "cursor_hide" ||
          msg.type === "cursor_center"
        ) {
          if (pendingCursorMoves.has(id)) flushCursorBatch();
          relayToDecks({ ...msg, fromId: id, fromName: entry.name, color: entry.color });
          if (msg.type === "cmd" && msg.label) {
            broadcastPresence({ by: entry.name, label: String(msg.label).slice(0, 32) });
          }
        }
      },
      () => {
        pendingCursorMoves.delete(id);
        remotes.delete(id);
        relayToDecks({ type: "cursor_remove", fromId: id });
        broadcastPresence({ by: entry.name, label: "left" });
      }
    );
  }
});

server.listen(PORT, HOST, () => {
  const ips = getLanIps();
  console.log("");
  console.log("  CARKAROO MULTI-LAPTOP & MULTI-PHONE PRESENTATION SERVER");
  console.log("  =======================================================");
  console.log(`  Presentation (This Laptop):  http://localhost:${PORT}/`);
  if (ips.length) {
    ips.forEach((ip, i) => {
      console.log(`  Extra Laptop${i === 0 ? " (Sync Deck)" : "            "}: http://${ip}:${PORT}/`);
      console.log(`  Phone Remote${i === 0 ? " (Primary)  " : "            "}: http://${ip}:${PORT}/remote`);
    });
  } else {
    console.log(`  Extra Laptop (Sync Deck):    http://<YOUR-LAPTOP-IP>:${PORT}/`);
    console.log(`  Phone Remote:                http://<YOUR-LAPTOP-IP>:${PORT}/remote`);
  }
  console.log("  Tip: Press [Q] on the presentation to show pairing URLs & QR code.");
  console.log("");
});

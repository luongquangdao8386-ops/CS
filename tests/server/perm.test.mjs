// d1.30 (rà soát cuối): bảng quyền ↔ hàm xử lý ↔ chỗ app gọi. Đọc mã nguồn (không chạy máy chủ) nên bắt được lỗi trước khi dán Code.gs:
// action có trong bảng mà không có hàm (FEATURE_NOT_ENABLED), hàm không có trong bảng (FORBIDDEN), app gọi action không có,
// action cần PIN mà app gọi không hỏi PIN, action ghi mà app gọi như action đọc, action offline gọi ngoài hàng chờ…
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function actionTable() {
  const src = read('server/src/07_perm.js');
  const body = src.slice(src.indexOf('var ACTION_TABLE_'), src.indexOf('var ACTION_REGISTRY'));
  return [...body.matchAll(/'([^'|]+)\|([^'|]+)\|([^'|]+)\|([^'|]+)'/g)].map((m) => ({ code: m[1], level: m[2], net: m[3], rw: m[4] }));
}

function handlerCodes() {
  const src = read('server/src/09_api.js');
  const body = src.slice(src.indexOf('var HANDLERS_'), src.indexOf('var PUBLIC_ACTIONS_'));
  return [...body.matchAll(/^\s*'([a-z0-9]+\.[a-zA-Z.]+)':\s*function/gm)].map((m) => m[1]);
}

function objKeys(name) {
  const src = read('server/src/09_api.js');
  const m = src.match(new RegExp('var ' + name + ' = \\{([^}]*)\\}'));
  return [...m[1].matchAll(/'([^']+)':/g)].map((x) => x[1]).sort();
}

/** Mọi chỗ app gọi action: {code: Set(cách gọi)} — cách gọi: api, can, enqueue, writeOnline, writeWithPin, action (đối tượng hàng chờ) */
function appUses() {
  const files = [];
  (function walk(d) {
    for (const f of fs.readdirSync(path.join(root, d))) {
      const p = path.join(d, f);
      if (fs.statSync(path.join(root, p)).isDirectory()) walk(p);
      else if (p.endsWith('.js') && !p.endsWith('dict.js')) files.push(p);
    }
  })('js');
  const uses = {};
  const add = (code, how, f) => { (uses[code] ??= new Map()).set(how, f); };
  for (const f of files) {
    const s = read(f);
    // Đối số đầu (cả dạng điều kiện a ? 'x.y' : 'x.z')
    for (const m of s.matchAll(/\b(writeWithPin|writeOnline|api|can|enqueue)\(([^,()]*)[,)]/g)) {
      for (const q of m[2].matchAll(/'([a-z0-9]+\.[a-zA-Z.]+)'/g)) add(q[1], m[1], f);
    }
    for (const m of s.matchAll(/\baction:\s*'([a-z0-9]+\.[a-zA-Z.]+)'/g)) add(m[1], 'action', f);
  }
  return uses;
}

test('bảng quyền: không trùng mã, đúng dạng; mỗi action có đúng một hàm xử lý và ngược lại', () => {
  const t = actionTable();
  assert.ok(t.length > 60, 'đọc được bảng ' + t.length);
  const codes = t.map((x) => x.code);
  assert.deepEqual(codes.filter((c, i) => codes.indexOf(c) !== i), [], 'trùng mã');
  for (const x of t) {
    assert.match(x.code, /^[a-z0-9]+\.[a-zA-Z.]+$/, x.code);
    assert.ok(['0', 'S', 'O', '1', '2', '3', '4'].includes(x.level), x.code + ' cấp ' + x.level);
    assert.ok(['public', 'session', 'net', 'offline', 'pin', 'cache'].includes(x.net), x.code + ' mạng ' + x.net);
    assert.ok(['R', 'W'].includes(x.rw), x.code);
    // Action ghi cần biết người ghi: không public; offline chỉ cho ghi
    if (x.rw === 'W') assert.notEqual(x.level, '0', x.code + ' ghi mà không cần phiên');
    if (x.net === 'offline') assert.equal(x.rw, 'W', x.code);
  }
  const h = handlerCodes();
  assert.deepEqual(codes.filter((c) => !h.includes(c)), [], 'có trong bảng, thiếu hàm xử lý');
  assert.deepEqual(h.filter((c) => !codes.includes(c)), [], 'có hàm, thiếu trong bảng quyền');
});

test('action công khai = cấp 0; bảo trì chỉ cho action đọc', () => {
  const t = actionTable();
  const pub = t.filter((x) => x.level === '0').map((x) => x.code).sort();
  assert.deepEqual(objKeys('PUBLIC_ACTIONS_'), pub);
  assert.ok(pub.includes('feed.isoEvidence'));
  const byCode = Object.fromEntries(t.map((x) => [x.code, x]));
  for (const c of objKeys('MAINTENANCE_ALLOW_')) {
    assert.ok(byCode[c], c);
    assert.notEqual(byCode[c].rw, 'W', c + ' ghi khi bảo trì');
  }
});

test('app gọi đúng action: có trong bảng; cần PIN thì qua writeWithPin; ghi qua writeOnline/hàng chờ; offline qua hàng chờ', () => {
  const t = Object.fromEntries(actionTable().map((x) => [x.code, x]));
  const uses = appUses();
  assert.ok(Object.keys(uses).length > 50, 'đọc được ' + Object.keys(uses).length + ' action app gọi');
  const bad = [];
  for (const [code, how] of Object.entries(uses)) {
    const d = t[code];
    const where = [...how].map(([k, f]) => k + '@' + f).join(', ');
    if (!d) { bad.push(`${code}: app gọi (${where}) mà máy chủ không có`); continue; }
    if (d.net === 'pin' && how.has('writeOnline')) bad.push(`${code}: cần PIN mà gọi writeOnline (không hỏi PIN) — ${where}`);
    if (d.rw === 'W' && how.has('api')) bad.push(`${code}: action ghi mà gọi api() (thiếu operation_id) — ${where}`);
    if (d.rw === 'R' && (how.has('writeOnline') || how.has('writeWithPin') || how.has('enqueue'))) bad.push(`${code}: action đọc mà gọi như ghi — ${where}`);
    if (how.has('enqueue') && d.net !== 'offline') bad.push(`${code}: vào hàng chờ offline mà máy chủ không cho — ${where}`);
  }
  assert.deepEqual(bad, []);
});

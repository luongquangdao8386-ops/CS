// Cài máy chủ THẬT tự động (tools/deploy-server.mjs + .github/workflows/cai-may-chu.yml) với Google giả:
// chỉ đổi đúng tệp mã, giữ link /exec, hỏng thì quay lại bản cũ, không in khóa / ID ra nhật ký công khai.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployServer, parseKey, DeployError } from '../../tools/deploy-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const SCRIPT = 'scriptThatScriptThatScriptThat01', DEP = 'deployThatDeployThatDeployThat01';
const SECRET = { refresh: '1//refresh-refresh-refresh-refresh-1', client: 'client-secret-client-secret-123', access: 'ya29.access-access-access-access-1' };
const KEY = JSON.stringify({ tokens: { default: { type: 'authorized_user', client_id: 'cid', client_secret: SECRET.client, refresh_token: SECRET.refresh } } });
const codeOf = (ver, schema = '1.7.0', app = 'CS') => `var APP_ID = '${app}';\nvar SERVER_VERSION = '${ver}';\nvar SCHEMA_VERSION = '${schema}';  // ghi chú\nfunction doPost() {}\n`;
const CONFIG = `  var THAT = 'https://script.google.com/macros/s/${DEP}/exec'; // CS_MayChu_THAT\n    BUILD_VERSION: '1.0.0-d2'\n`;
const WEB = { access: 'ANYONE_ANONYMOUS', executeAs: 'USER_DEPLOYING' };

/** Google giả: dự án có tệp mã "Mã" (tên mặc định của giao diện tiếng Việt), một tệp khác và manifest thiếu phần webapp */
function google(o = {}) {
  const st = {
    head: o.head || [{ name: 'appsscript', type: 'JSON', source: '{"timeZone":"Asia/Ho_Chi_Minh"}', lastModifyUser: { email: 'ai@vidu.vn' } }, { name: 'Mã', type: 'SERVER_JS', source: codeOf('1.0.0-d1') }, { name: 'ghi_chu', type: 'SERVER_JS', source: '// riêng' }],
    versions: {}, depNo: 7, writes: [], logs: [], masked: [], web: true
  };
  st.versions[7] = structuredClone(st.head);
  const J = (status, body) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const E = (status, message) => J(status, { error: { code: status, message } });
  const dep = () => ({ deploymentId: DEP, deploymentConfig: { versionNumber: st.depNo }, entryPoints: st.web ? [{ entryPointType: 'WEB_APP', webApp: { url: 'x', entryPointConfig: WEB } }] : [] });
  const fetch = async (url, opt) => {
    const u = new URL(url), m = opt.method, body = opt.body && opt.body.startsWith('{') ? JSON.parse(opt.body) : null;
    const hit = o.on && o.on({ m, p: u.pathname, body, st, E, J });
    if (hit) return hit;
    if (u.host === 'oauth2.googleapis.com') return new URLSearchParams(opt.body).get('refresh_token') === SECRET.refresh ? J(200, { access_token: SECRET.access }) : J(400, { error: 'invalid_grant' });
    if (u.host === 'script.google.com') {
      const f = st.versions[st.depNo].find((x) => /APP_ID/.test(x.source));
      const cfg = JSON.parse(st.versions[st.depNo].find((x) => x.type === 'JSON').source);
      if (st.depNo !== 7 && !cfg.webapp) return J(404, '<html>không có ứng dụng web</html>');
      return J(200, { ok: true, data: { app_id: 'CS', server_version: f.source.match(/SERVER_VERSION = '([^']+)/)[1] } });
    }
    assert.equal(opt.headers.authorization, `Bearer ${SECRET.access}`);
    const base = `/v1/projects/${SCRIPT}`;
    if (!u.pathname.startsWith(base + '/')) return E(404, 'Requested entity was not found.');
    const p = u.pathname.slice(base.length);
    if (m !== 'GET') st.writes.push(`${m} ${p.split('/')[1]}`);
    if (m === 'GET' && p === '/content') return J(200, { scriptId: SCRIPT, files: u.searchParams.get('versionNumber') ? st.versions[u.searchParams.get('versionNumber')] : st.head });
    if (m === 'PUT' && p === '/content') { st.head = structuredClone(body.files); return J(200, { files: st.head }); }
    if (m === 'POST' && p === '/versions') { const n = Math.max(...Object.keys(st.versions)) + 1; st.versions[n] = structuredClone(st.head); return J(200, { versionNumber: n }); }
    if (p === `/deployments/${DEP}`) { if (m === 'PUT') st.depNo = body.deploymentConfig.versionNumber; return J(200, dep()); }
    return E(404, 'Requested entity was not found.');
  };
  const run = (job = 'cai', code = codeOf('1.0.0-d2'), env = {}) => deployServer({
    fetch, env: { KHOA_GOOGLE: KEY, ID_TAP_LENH: SCRIPT, ...env }, job, code, config: CONFIG, sleep: async () => {}, log: (s) => st.logs.push(s), mask: (s) => st.masked.push(s)
  });
  return { st, run };
}
const fail = async (p, re) => { let err = null; await p.catch((e) => { err = e; }); assert.ok(err instanceof DeployError, `phải báo lỗi có hướng dẫn, đang là: ${err}`); assert.match(err.message, re); return err.message; };
const src = (files, name) => files.find((f) => f.name === name).source;

test('cài: chỉ thay tệp mã Checksheet, giữ tệp khác, link /exec sang phiên bản mới và máy chủ trả lời đúng bản', async () => {
  const { st, run } = google();
  assert.deepEqual(await run(), { from: '1.0.0-d1', to: '1.0.0-d2', changed: true });
  assert.deepEqual(st.writes, ['PUT content', 'POST versions', 'PUT deployments']);
  assert.equal(st.depNo, 8);
  assert.equal(src(st.head, 'Mã'), codeOf('1.0.0-d2'));
  assert.equal(src(st.head, 'ghi_chu'), '// riêng');
  // Manifest thiếu phần webapp thì link /exec mất: lấy đúng quyền đang chạy, giữ phần còn lại
  assert.deepEqual(JSON.parse(src(st.head, 'appsscript')), { timeZone: 'Asia/Ho_Chi_Minh', webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' } });
  assert.ok(st.head.every((f) => Object.keys(f).sort().join() === 'name,source,type'));
  // Chạy lại: đã đúng bản, không tạo thêm phiên bản
  st.writes.length = 0;
  assert.equal((await run()).changed, false);
  assert.deepEqual(st.writes, []);
});

test('kiem-tra: không ghi gì, nói đang chạy bản nào và lần tới cài bản nào', async () => {
  const { st, run } = google();
  assert.equal((await run('kiem-tra')).changed, false);
  assert.deepEqual(st.writes, []);
  assert.match(st.logs.join('\n'), /1\.0\.0-d1.*\n.*1\.0\.0-d1 → 1\.0\.0-d2\. Chưa đổi gì/);
});

test('máy chủ mới không trả lời đúng, hoặc link /exec không còn là ứng dụng web → tự quay lại bản cũ, cả mã lẫn bản triển khai', async () => {
  const dead = google({ on: ({ p, st, J }) => (/\/exec$/.test(p) && st.depNo === 8 ? J(200, '<html>Lỗi</html>') : null) });
  await fail(dead.run(), /chưa trả lời đúng bản 1\.0\.0-d2.*Đã quay lại bản 1\.0\.0-d1/);
  const noWeb = google({ on: ({ m, p, body, st }) => { if (m === 'PUT' && /deployments/.test(p)) st.web = body.deploymentConfig.versionNumber === 7; return null; } });
  await fail(noWeb.run(), /không còn là ứng dụng web.*Đã quay lại bản 1\.0\.0-d1/);
  for (const { st } of [dead, noWeb]) {
    assert.equal(st.depNo, 7);
    assert.equal(src(st.head, 'Mã'), codeOf('1.0.0-d1'));
    assert.equal(src(st.head, 'appsscript'), '{"timeZone":"Asia/Ho_Chi_Minh"}');
  }
});

test('Google lỗi giữa chừng: chưa đổi link thì trả mã cũ; không quay lại được thì chỉ cách làm tay', async () => {
  const a = google({ on: ({ m, p, E }) => (m === 'POST' && /versions/.test(p) ? E(400, 'Quá 200 phiên bản') : null) });
  await fail(a.run(), /Quá 200 phiên bản.*Đã quay lại bản 1\.0\.0-d1/);
  assert.deepEqual([a.st.depNo, src(a.st.head, 'Mã')], [7, codeOf('1.0.0-d1')]);
  let puts = 0;
  const b = google({ on: ({ m, p, E }) => ((m === 'POST' && /versions/.test(p)) || (m === 'PUT' && /content/.test(p) && ++puts > 1) ? E(400, 'hỏng') : null) });
  await fail(b.run(), /KHÔNG tự quay lại được.*chọn phiên bản 7 → Triển khai/);
  // Lỗi tạm thời của Google (5xx, 429) thì thử lại, không báo hỏng
  let n = 0;
  const c = google({ on: ({ m, p, E }) => (m === 'PUT' && /content/.test(p) && ++n < 3 ? E(503, 'bận') : null) });
  assert.equal((await c.run()).changed, true);
});

test('bản cần migrateSchema: đưa mã lên rồi dừng, app vẫn chạy bản cũ; chọn cai-sau-migrate mới đổi', async () => {
  const { st, run } = google();
  const code = codeOf('1.0.0-d2', '1.8.0');
  await fail(run('cai', code), /migrateSchema/);
  assert.deepEqual([st.depNo, src(st.head, 'Mã')], [7, code]);
  assert.equal((await run('cai-sau-migrate', code)).changed, true);
  assert.equal(st.depNo, 8);
});

test('sai dự án, sai khóa, chưa bật API, thiếu khóa → dừng trước khi đổi, lời báo nói phải làm gì', async () => {
  const me = google({ head: [{ name: 'appsscript', type: 'JSON', source: '{}' }, { name: 'Code', type: 'SERVER_JS', source: codeOf('1.0.0-d1', '1.7.0', 'ME') }] });
  const two = google({ head: [{ name: 'appsscript', type: 'JSON', source: '{}' }, ...['Code', 'Mã'].map((name) => ({ name, type: 'SERVER_JS', source: codeOf('1.0.0-d1') }))] });
  const thu = google({ on: ({ p, E }) => (/deployments/.test(p) ? E(404, 'not found') : null) });
  const off = google({ on: ({ p, E }) => (/content/.test(p) ? E(403, 'User has not enabled the Apps Script API. Enable it by visiting https://script.google.com/home/usersettings') : null) });
  const few = google({ on: ({ p, E }) => (/content/.test(p) ? E(403, 'Request had insufficient authentication scopes.') : null) });
  const plain = google();
  await fail(me.run(), /không phải máy chủ Checksheet/);
  await fail(two.run(), /hơn một tệp mã Checksheet/);
  await fail(thu.run(), /không có link \/exec THẬT/);
  await fail(off.run(), /Chưa bật Apps Script API/);
  await fail(few.run(), /thiếu quyền.*tick hết các ô/);
  await fail(plain.run('cai', undefined, { ID_TAP_LENH: 'duAnKhacDuAnKhacDuAnKhac' }), /Không tìm thấy dự án/);
  await fail(plain.run('cai', undefined, { ID_TAP_LENH: '' }), /Chưa lưu ID_TAP_LENH/);
  await fail(plain.run('cai', undefined, { KHOA_GOOGLE: '' }), /Chưa lưu KHOA_GOOGLE/);
  await fail(plain.run('cai', undefined, { KHOA_GOOGLE: KEY.slice(0, 60) }), /chép lại cả dòng/);
  await fail(plain.run('cai', undefined, { KHOA_GOOGLE: KEY.replace(SECRET.refresh, 'cu') }), /hết hiệu lực/);
  await fail(plain.run('cai', codeOf('1.0.0-d3')), /không khớp/);
  await fail(plain.run('xoa'), /Không có việc/);
  for (const { st } of [me, two, thu, off, few, plain]) assert.deepEqual(st.writes, []);
});

test('nhật ký công khai: không có khóa, ID, email kể cả khi Google chèn vào lời lỗi; khóa được đánh dấu để GitHub che', async () => {
  const { st, run } = google({ on: ({ m, p, E }) => (m === 'POST' && /versions/.test(p) ? E(400, `Script ${SCRIPT} of ai@vidu.vn https://script.google.com/d/${SCRIPT}/edit ${SECRET.access}`) : null) });
  const all = [await fail(run(), /\[id\].*\[email\].*\[link\]/), ...st.logs].join('\n');
  for (const x of [SCRIPT, DEP, 'vidu', SECRET.refresh, SECRET.client, SECRET.access]) assert.ok(!all.includes(x), x);
  for (const x of [SCRIPT, SECRET.refresh, SECRET.client, SECRET.access]) assert.ok(st.masked.includes(x), x);
});

test('khóa: nhận tệp của clasp 3, clasp 2, và khi chép từ cửa sổ dòng lệnh bị xuống dòng giữa chừng', () => {
  const want = { refresh_token: SECRET.refresh, client_id: 'cid', client_secret: SECRET.client };
  assert.deepEqual(parseKey(KEY), want);
  assert.deepEqual(parseKey(`${KEY.slice(0, 80)}\r\n${KEY.slice(80)}\n`), want);
  assert.deepEqual(parseKey(JSON.stringify({ token: { refresh_token: SECRET.refresh }, oauth2ClientSettings: { clientId: 'cid', clientSecret: SECRET.client }, isLocalCreds: false })), want);
});

test('mã thật trong kho đọc được số bản, schema, link /exec; workflow chỉ chạy từ main, không cấp quyền, không dùng action ngoài', async () => {
  const code = read('apps-script/Code.gs'), config = read('config.js');
  // Khóa rỗng là bước kiểm ngay sau khi đọc xong mã và config
  await fail(deployServer({ fetch: null, env: {}, job: 'cai', code, config, sleep: null, log: () => {} }), /Chưa lưu KHOA_GOOGLE/);
  const y = read('.github/workflows/cai-may-chu.yml').replace(/^\s*#.*$/gm, '');
  assert.match(y, /on:\n {2}push:\n {4}branches: \[main\]\n {4}paths: \['apps-script\/Code\.gs'\]\n {2}workflow_dispatch:/);
  assert.match(y, /^permissions: \{\}$/m);
  assert.match(y, /environment: THAT/);
  assert.match(y, /if: github\.ref == 'refs\/heads\/main'/);
  assert.ok(!/pull_request|workflow_run|uses:|issue/.test(y));
  // Chữ người bấm chọn không được chèn thẳng vào lệnh
  assert.ok(![...y.matchAll(/run:.*(?:\n {10}.*)*/g)].some((m) => m[0].includes('${{')));
});

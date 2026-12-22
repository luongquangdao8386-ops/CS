// Cài máy chủ THẬT tự động (GitHub Actions, .github/workflows/cai-may-chu.yml): đưa apps-script/Code.gs lên dự án Apps Script rồi trỏ
// link /exec đang dùng sang phiên bản mới — đúng việc người dùng vẫn làm bằng tay (dán Code.gs → Quản lý bản triển khai → Phiên bản mới).
// Không dùng thư viện ngoài: chỗ này cầm khóa Google nên càng ít mã lạ càng tốt.
// Nhật ký chạy của repo công khai ai cũng đọc được: chỉ in số bản và kết quả, lời của Google phải qua clean().
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const API = 'https://script.googleapis.com/v1/projects/';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const JOBS = ['kiem-tra', 'cai', 'cai-sau-migrate'];

/** Lỗi có lời hướng dẫn cho người dùng; `kept` = cố ý giữ mã vừa đưa lên (đợi migrate), không quay lại */
export class DeployError extends Error {
  constructor(message, kept = false) { super(message); this.kept = kept; }
}

/** Che link, email, mã dài trước khi in ra nhật ký công khai */
export function clean(s) {
  return String(s).replace(/https?:\/\/\S+/gi, '[link]').replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:]+/g, '[email]')
    .replace(/[A-Za-z0-9_-]{25,}/g, '[id]').replace(/\s+/g, ' ').slice(0, 300);
}

/** Đọc khóa: nội dung ~/.clasprc.json của clasp 3 (tokens.default) hoặc clasp 2 (token + oauth2ClientSettings) */
export function parseKey(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new DeployError('Chưa lưu KHOA_GOOGLE trong GitHub (Settings → Environments → THAT).');
  let j = null;
  // Chép từ cửa sổ dòng lệnh có thể lẫn dấu xuống dòng
  for (const s of [raw, raw.replace(/[\r\n]+/g, '')]) { try { j = JSON.parse(s); break; } catch { /* thử cách sau */ } }
  const t = j && ((j.tokens && j.tokens.default) || (j.token && { ...j.token, client_id: (j.oauth2ClientSettings || {}).clientId, client_secret: (j.oauth2ClientSettings || {}).clientSecret }));
  if (!t || !t.refresh_token || !t.client_id || !t.client_secret) throw new DeployError('KHOA_GOOGLE không đủ nội dung: chép lại cả dòng, từ dấu { đầu tới dấu } cuối.');
  return { refresh_token: t.refresh_token, client_id: t.client_id, client_secret: t.client_secret };
}

const pick = (src, name) => (String(src).match(new RegExp(`^var ${name} = '([^']*)'`, 'm')) || [])[1] || '';
const isCs = (f) => f.type === 'SERVER_JS' && pick(f.source, 'APP_ID') === 'CS';
const same = (a, b) => String(a).replace(/\r\n/g, '\n').trimEnd() === String(b).replace(/\r\n/g, '\n').trimEnd();
/** Chỉ gửi lại ba trường của tệp (Google trả kèm email người sửa, thời điểm…) */
const bare = (files) => files.map(({ name, type, source }) => ({ name, type, source }));

/**
 * @param {object} o { fetch, env: {KHOA_GOOGLE, ID_TAP_LENH}, job, code, config, sleep, log, mask }
 * @returns {Promise<{from: string, to: string, changed: boolean}>}
 */
export async function deployServer({ fetch, env, job, code, config, sleep, log, mask = () => {} }) {
  if (!JOBS.includes(job)) throw new DeployError(`Không có việc "${clean(job)}".`);
  const to = pick(code, 'SERVER_VERSION'), schema = pick(code, 'SCHEMA_VERSION');
  const exec = (config.match(/var THAT = '(https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec)'/) || []);
  if (pick(code, 'APP_ID') !== 'CS' || !to || !schema || !exec[2]) throw new DeployError('Mã trong kho không đúng: thiếu APP_ID, số bản hoặc link /exec THẬT.');
  if (!config.includes(`BUILD_VERSION: '${to}'`)) throw new DeployError(`Số bản app và máy chủ trong kho không khớp (máy chủ ${to}).`);
  const key = parseKey(env.KHOA_GOOGLE);
  const scriptId = String(env.ID_TAP_LENH || '').trim();
  if (!scriptId) throw new DeployError('Chưa lưu ID_TAP_LENH trong GitHub (Settings → Environments → THAT).');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(scriptId)) throw new DeployError('ID_TAP_LENH không đúng dạng: chỉ dán ID tập lệnh, không dán cả link.');
  [key.refresh_token, key.client_secret, scriptId].forEach(mask);

  const call = async (url, opt, tries, limitMs = 90000) => {
    for (let i = 1; ; i++) {
      let res = null, text = '';
      try { res = await fetch(url, { ...opt, signal: AbortSignal.timeout(limitMs) }); text = await res.text(); } catch (e) {
        if (i < tries) { await sleep(3000 * i); continue; }
        throw new DeployError(`Không gọi được Google: ${clean(e.message)}`);
      }
      if (i < tries && (res.status === 429 || res.status >= 500)) { await sleep(3000 * i); continue; }
      let body = null;
      try { body = JSON.parse(text); } catch { /* Google trả trang HTML khi lỗi */ }
      return { status: res.status, body };
    }
  };

  const tk = await call(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', ...key }).toString() }, 3);
  if (tk.status !== 200 || !tk.body || !tk.body.access_token) {
    if (tk.body && tk.body.error === 'invalid_grant') throw new DeployError('Khóa Google đã hết hiệu lực hoặc bị thu hồi: lấy khóa mới và lưu lại KHOA_GOOGLE.');
    throw new DeployError(`Google không nhận khóa (${tk.status}${tk.body ? ' ' + clean(tk.body.error || '') : ''}).`);
  }
  mask(tk.body.access_token);

  /** Gọi Apps Script API. Tạo phiên bản (POST) không tự gọi lại, tránh ra hai phiên bản */
  const api = async (method, p, body) => {
    const r = await call(API + scriptId + p, { method, headers: { authorization: `Bearer ${tk.body.access_token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, method === 'POST' ? 1 : 3);
    if (r.status === 200 && r.body) return r.body;
    const msg = (r.body && r.body.error && r.body.error.message) || '';
    if (/has not enabled the Apps Script API/i.test(msg)) throw new DeployError('Chưa bật Apps Script API: mở script.google.com/home/usersettings, bật "API Google Apps Script", đợi vài phút rồi chạy lại.');
    if (/insufficient authentication scopes/i.test(msg)) throw new DeployError('Khóa Google thiếu quyền: lúc đăng nhập chưa tick đủ các ô. Lấy khóa lại (HUONG_DAN Phần BJ, Bước 2), tick hết các ô, rồi lưu đè KHOA_GOOGLE.');
    if (r.status === 404) throw new DeployError(p.startsWith('/deployments') ? 'Dự án này không có link /exec THẬT: ID_TAP_LENH đang là của dự án khác (cần CS_MayChu_THAT).' : 'Không tìm thấy dự án: ID_TAP_LENH sai, hoặc khóa lấy bằng tài khoản Google khác.');
    if (r.status === 403) throw new DeployError(`Khóa Google không có quyền với dự án này: ${clean(msg)}`);
    throw new DeployError(`Google báo lỗi ${r.status}: ${clean(msg)}`);
  };

  /** Hỏi thẳng máy chủ THẬT đang chạy bản nào; '' = không trả lời đúng */
  const live = async () => {
    try {
      const r = await call(exec[1], { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api_contract_version: '1.0', action: 'system.getPublicState', payload: {}, device_id: randomUUID(), app_version: to }) }, 1, 20000);
      const d = r.body && r.body.ok && r.body.data;
      return d && d.app_id === 'CS' ? String(d.server_version) : '';
    } catch { return ''; }
  };
  const waitLive = async (ver) => {
    for (let i = 0; i < 12; i++) {
      if (await live() === ver) return true;
      await sleep(10000);
    }
    return false;
  };

  // ----- Kiểm tra trước, chưa đổi gì -----
  const head = await api('GET', '/content');
  const mine = (head.files || []).filter(isCs);
  if (mine.length !== 1) throw new DeployError(mine.length ? 'Dự án có hơn một tệp mã Checksheet: xóa tệp thừa trong Apps Script rồi chạy lại.' : 'Dự án này không phải máy chủ Checksheet: xem lại ID_TAP_LENH.');
  const dep = await api('GET', `/deployments/${exec[2]}`);
  const oldNo = dep.deploymentConfig && dep.deploymentConfig.versionNumber;
  const web = (dep.entryPoints || []).find((e) => e.entryPointType === 'WEB_APP');
  const webCfg = web && web.webApp && web.webApp.entryPointConfig;
  if (!oldNo || !webCfg || !webCfg.access || !webCfg.executeAs) throw new DeployError('Bản triển khai THẬT không phải ứng dụng web có số phiên bản: triển khai tay một lần rồi chạy lại.');
  const running = ((await api('GET', `/content?versionNumber=${oldNo}`)).files || []).find(isCs);
  if (!running) throw new DeployError('Phiên bản đang triển khai không phải mã Checksheet: xem lại ID_TAP_LENH.');
  const from = pick(running.source, 'SERVER_VERSION'), oldSchema = pick(running.source, 'SCHEMA_VERSION');
  const now = await live();
  log(`Máy chủ THẬT: đang triển khai ${from}${now ? (now === from ? ', trả lời đúng' : `, nhưng trả lời ${clean(now)}`) : ', KHÔNG trả lời'}. Mã trong kho: ${to}.`);
  const needMigrate = oldSchema !== schema;
  if (needMigrate) log(`Bảng tính cần migrateSchema (${oldSchema || '?'} → ${schema}).`);

  if (same(running.source, code)) {
    if (!now) throw new DeployError('Máy chủ THẬT đã đúng bản nhưng không trả lời: mở app xem lỗi, hoặc chạy lại sau vài phút.');
    log(`Máy chủ đã đúng bản ${to}, không phải cài.`);
    return { from, to, changed: false };
  }
  if (job === 'kiem-tra') {
    log(`Kiểm tra xong, nối được với Google. Lần cài tới: ${from} → ${to}. Chưa đổi gì.`);
    return { from, to, changed: false };
  }

  // ----- Cài -----
  // Tệp khác và manifest của dự án giữ nguyên; phần webapp lấy đúng quyền đang chạy (thiếu phần này thì link /exec mất)
  const files = bare(head.files).map((f) => {
    if (f.name === mine[0].name && f.type === 'SERVER_JS') return { ...f, source: code };
    if (f.type !== 'JSON') return f;
    return { ...f, source: JSON.stringify({ ...JSON.parse(f.source), webapp: { executeAs: webCfg.executeAs, access: webCfg.access } }, null, 2) };
  });
  const setVersion = (no, ver) => api('PUT', `/deployments/${exec[2]}`, { deploymentConfig: { scriptId, versionNumber: no, manifestFileName: 'appsscript', description: ver } });
  let switched = false;
  try {
    await api('PUT', '/content', { files });
    log('Đã đưa mã mới lên Apps Script.');
    if (needMigrate && job !== 'cai-sau-migrate') {
      throw new DeployError('Bản này cần migrateSchema. Mã mới đã nằm trong Apps Script nhưng app vẫn chạy bản cũ. Làm tiếp: mở CS_MayChu_THAT → tải lại trang → chọn hàm migrateSchema → Chạy; xong thì vào GitHub → Actions → Cài máy chủ THẬT → Run workflow → chọn "cai-sau-migrate".', true);
    }
    const made = await api('POST', '/versions', { description: `${to} (GitHub)` });
    if (!made.versionNumber) throw new DeployError('Google không trả số phiên bản mới.');
    switched = true;
    const after = await setVersion(made.versionNumber, `${to} (GitHub)`);
    if (!(after.entryPoints || []).some((e) => e.entryPointType === 'WEB_APP')) throw new DeployError('Sau khi đổi phiên bản, link /exec không còn là ứng dụng web.');
    log(`Đã trỏ link /exec sang phiên bản ${made.versionNumber}, đợi máy chủ trả lời…`);
    if (!await waitLive(to)) throw new DeployError(`Đợi 2 phút mà máy chủ chưa trả lời đúng bản ${to}.`);
  } catch (e) {
    if (e.kept) throw e;
    let back;
    try {
      await api('PUT', '/content', { files: bare(head.files) });
      if (switched) await setVersion(oldNo, from);
      back = !switched || await waitLive(from) ? `Đã quay lại bản ${from}, app vẫn dùng được.` : `Đã trỏ lại bản ${from} nhưng máy chủ chưa trả lời: mở app kiểm tra.`;
    } catch (e2) {
      back = `KHÔNG tự quay lại được (${clean(e2.message)}): mở CS_MayChu_THAT → Triển khai → Quản lý bản triển khai → Sửa → chọn phiên bản ${oldNo} → Triển khai.`;
    }
    throw new DeployError(`${e instanceof DeployError ? e.message : clean(e.message)} ${back}`);
  }
  log(`Xong: máy chủ THẬT ${from} → ${to}, đã hỏi lại và trả lời đúng bản.`);
  return { from, to, changed: true };
}

/* ---------- Chạy trong GitHub Actions ---------- */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  const out = (s) => {
    console.log(s);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${s}\n\n`);
  };
  try {
    await deployServer({
      fetch, env: process.env, job: process.env.VIEC || 'kiem-tra', code: read('apps-script/Code.gs'), config: read('config.js'),
      sleep: (ms) => new Promise((r) => { setTimeout(r, ms); }), log: out, mask: (s) => console.log(`::add-mask::${s}`)
    });
  } catch (e) {
    out(`❌ ${e instanceof DeployError ? e.message : clean(e.message)}`);
    process.exitCode = 1;
  }
}

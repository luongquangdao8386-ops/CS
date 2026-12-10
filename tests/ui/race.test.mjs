// d1.31: phiếu trước vừa gửi xong (sự kiện cs:sent → invalidate() xóa bộ nhớ tạm) đúng lúc màn phiếu sau đang đọc dữ liệu trên máy.
// Trước d1.31 lần đọc dở trả undefined / ghi vào null → quét máy tiếp theo thấy "Lỗi trên máy" ((intermediate value) is not iterable,
// Cannot read properties of null (reading 'set')). Tái hiện được bằng 100 máy × 40 ngày, CPU chậm 4 lần (đo ngoài repo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';

test('bộ nhớ tạm: invalidate() giữa lúc đang đọc không làm hỏng lần đọc đó; lần đọc sau đọc lại; nhiều màn đọc cùng lúc dùng chung một lần đọc', async () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  const app = await openApp({ env, now: NOW, viewport: { width: 390, height: 844 }, mobile: true });
  try {
    const { page, base } = app;
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', OWNER_CODE);
    await page.fill('#pin', OWNER_PIN);
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    const r = await page.evaluate(async (b) => {
      const d = await import(b + 'js/data.js');
      d.invalidate();
      // Đọc rồi xóa bộ nhớ tạm ngay (như cs:sent đến giữa lúc màn phiếu đang đọc)
      const pMac = d.recs('MACHINE');
      const pUsers = d.users();
      const pBoot = d.boot();
      const pCan = d.can('check.submit');
      d.invalidate();
      const [macs, us, boot, can] = await Promise.all([pMac, pUsers, pBoot, pCan]);
      // Hai màn đọc cùng lúc: một lần đọc
      const a1 = d.recs('RUN'), a2 = d.recs('RUN');
      // Đọc sau invalidate: lần đọc mới (bản khác), cùng nội dung
      const before = await d.recs('MACHINE');
      d.invalidate();
      const after = await d.recs('MACHINE');
      return {
        macs: Array.isArray(macs) ? macs.length : String(macs), users: us instanceof Map ? us.size : String(us),
        boot: !!(boot && boot.permissions), can, same: a1 === a2, fresh: before !== after && before.length === after.length
      };
    }, base);
    assert.ok(typeof r.macs === 'number' && r.macs > 0, JSON.stringify(r));
    assert.ok(typeof r.users === 'number' && r.users > 0, JSON.stringify(r));
    assert.equal(r.boot, true);
    assert.equal(r.can, true);
    assert.equal(r.same, true);
    assert.equal(r.fresh, true);
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
});

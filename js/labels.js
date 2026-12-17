// Tem QR đồng hồ điện nước (d1.8): A4, nhỏ 70 × 37 mm (24 tem) hoặc lớn 105 × 74 mm (8 tem) — cùng khổ tem thiết bị của M&E.
// Nội dung (d1.34: chữ nằm dưới mã QR, tên đồng hồ in đậm): QR (link …/CS/#/r/<mã tem>), mã đồng hồ, loại, tên Việt, tên Trung, khu vực. Không logo.
import qrcode from '../vendor/qrcode-generator-2.0.4.mjs';
import { APP_BASE_URL, esc } from './core.js';

/** Link trên tem: mở bằng Camera iPhone vào thẳng app Checksheet; nút Quét trong app đọc mã tem */
export const qrLink = (key) => APP_BASE_URL + '#/r/' + key;

export function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); // vùng trắng 2 module (lề tem đã trắng)
}

/** items: [{code, qr_key, type_vi, type_zh, name_vi, name_zh, area}]; size: SMALL | LARGE */
export function labelSheetHtml(items, size) {
  const cls = size === 'LARGE' ? 'large' : 'small';
  const perPage = size === 'LARGE' ? 8 : 24;
  const pages = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages.map((page) => `<section class="label-page ${cls}">${page.map((it) => `<div class="label">
      <div class="label-qr">${qrSvg(qrLink(it.qr_key))}</div>
      <div class="label-text">
        <div class="label-code">${esc(it.code)}</div>
        <div class="label-type">${esc(it.type_vi)} · ${esc(it.type_zh)}</div>
        <div class="label-name">${esc(it.name_vi || '')}</div>
        <div class="label-name zh">${esc(it.name_zh || '')}</div>
        ${it.area ? `<div class="label-loc">${esc(it.area)}</div>` : ''}
      </div></div>`).join('')}</section>`).join('');
}

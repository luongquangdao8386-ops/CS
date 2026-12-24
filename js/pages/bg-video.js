// Quản trị → Ảnh nền: thẻ Video nền (d1.55, như M&E 1.0.0-d4.68). Chọn tệp MP4 ≤ 3 MB, app lấy cảnh đầu làm ảnh tĩnh rồi gửi cả hai
// (settings.bg.set, ô video, cấp 4, PIN). Máy chủ giữ riêng tư trên Drive; máy khác nhận ở lần đồng bộ kế tiếp sau khi đã đăng nhập (js/bg.js).
import { api, bi, esc, resMsg, blobToB64 } from '../core.js';
import { $, ICON, dialog, toast, brandHtml } from '../ui.js';
import { writeWithPin, writeFail, busy } from '../form.js';
import { drawScaled, canvasToBlob } from '../media.js';
import { bgVideo, rememberVideo, videoEl, playQuiet, reducedMotion, LAP_MAX_SEC } from '../bg.js';

/** Giới hạn của máy chủ (UI_BG_VIDEO_MAX_BYTES_ trong 39_ui_bg.js) */
const VIDEO_MAX_MB = 3;
/** Ảnh cảnh đầu phủ cả màn máy tính nên giữ nét bằng video */
const POSTER_EDGE = 1920, POSTER_MAX_BYTES = 1500000;

const previewHtml = (url, poster) => `<div class="bg-prev" style="background-image:url('${esc(poster)}')"><video src="${esc(url)}" muted autoplay loop playsinline aria-hidden="true" tabindex="-1"></video>${brandHtml()}</div>`;

/** Chờ một sự kiện của thẻ video; lỗi giải mã hoặc quá 20 giây → báo lỗi */
function videoEvent(v, name, start) {
  return new Promise((resolve, reject) => {
    const done = (fn, arg) => { clearTimeout(timer); v.removeEventListener(name, ok); v.removeEventListener('error', bad); fn(arg); };
    const ok = () => done(resolve), bad = () => done(reject, new Error('VIDEO'));
    const timer = setTimeout(bad, 20000);
    v.addEventListener(name, ok);
    v.addEventListener('error', bad);
    start();
  });
}

/** Mở thử video trên máy này và lấy cảnh đầu làm ảnh tĩnh JPEG; không giải mã được thì báo lỗi */
async function firstFrame(url) {
  const v = videoEl(url, '');
  try {
    await videoEvent(v, 'loadeddata', () => playQuiet(v)); // iPhone chỉ nạp hình khi có lệnh phát
    v.pause();
    await videoEvent(v, 'seeked', () => { v.currentTime = 0; });
    if (!v.videoWidth) throw new Error('VIDEO');
    const cv = drawScaled(v, v.videoWidth, v.videoHeight, POSTER_EDGE);
    let poster = null;
    for (const q of [0.92, 0.8, 0.65, 0.5]) {
      poster = await canvasToBlob(cv, 'image/jpeg', q);
      if (poster.size <= POSTER_MAX_BYTES) break;
    }
    cv.width = cv.height = 0;
    return { poster, w: v.videoWidth, h: v.videoHeight, sec: Math.round(v.duration) || 0 };
  } finally { v.pause(); v.removeAttribute('src'); }
}

/**
 * Trạng thái video trên máy chủ, lấy video về máy này nếu máy chưa có bản đó → 'on' | 'off' | 'old' (máy chủ trước d1.55 không biết action
 * này: trả FORBIDDEN) | phản hồi lỗi. Hỏi thẳng máy chủ, không suy từ dữ liệu đang giữ trên máy.
 */
export async function loadVideoState() {
  const have = bgVideo();
  const r = await api('settings.bg.video', { have: have ? have.rev : '' });
  if (!r.ok) return r.code === 'FORBIDDEN' ? 'old' : r;
  if (r.data.same) return 'on';
  await rememberVideo(r.data.rev ? { rev: r.data.rev, b64: r.data.content_b64, poster_b64: r.data.poster_b64 } : null);
  return bgVideo() ? 'on' : 'off';
}

/** Thẻ Video nền; state = loadVideoState(), ver = bản máy chủ đang chạy */
export function videoCardHtml(state, ver) {
  const on = state === 'on', v = bgVideo();
  const usable = on || state === 'off';
  return `<section class="card" id="bg-video"><div class="card-head"><h2>${bi('bg.video')}</h2>
    ${usable ? `<span class="badge ${on ? 't-navy' : 't-grey'}" id="bg-video-state">${bi(on ? 'bg.video_on' : 'bg.video_off')}</span>` : ''}</div>
  ${usable ? `<p class="muted small">${bi('bg.video_where', { X: VIDEO_MAX_MB, S: LAP_MAX_SEC })}</p>
  ${reducedMotion() ? `<p class="banner warn" id="bg-video-still">${bi('bg.video_still')}</p>` : ''}
  ${on && v ? previewHtml(v.url, v.poster) : ''}
  <div class="row"><label class="btn file${on ? '' : ' primary'}">${ICON.upload}<span>${bi(on ? 'bg.video_replace' : 'bg.video_pick')}</span><input type="file" id="bg-video-file" accept="video/mp4,.mp4" hidden></label>
    ${on ? `<button type="button" class="btn" id="bg-video-remove">${ICON.trash}<span>${bi('bg.video_remove')}</span></button>` : ''}</div>`
    : `<p>${state === 'old' ? bi('bg.video_server_old', { V: ver || '?' }) : esc(resMsg(state))}</p>
  <div class="row"><button type="button" class="btn" id="bg-video-retry">${ICON.refresh}<span>${bi('btn.retry')}</span></button></div>`}
</section>`;
}

/** Gắn nút của thẻ Video nền; again() = vẽ lại trang */
export function wireVideoCard(view, again) {
  const retry = $('#bg-video-retry', view);
  if (retry) retry.addEventListener('click', again);
  const inp = $('#bg-video-file', view);
  if (inp) inp.addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.type !== 'video/mp4' && !/\.mp4$/i.test(f.name)) { toast(bi('bg.video_type'), 'err'); return; }
    if (f.size > VIDEO_MAX_MB * 1048576) { toast(bi('bg.video_big', { M: (f.size / 1048576).toFixed(1), X: VIDEO_MAX_MB }), 'err'); return; }
    const lab = inp.closest('label');
    const url = URL.createObjectURL(f);
    let pUrl = '';
    try {
      busy(lab, true);
      let ff;
      try { ff = await firstFrame(url); } catch (err) { toast(bi('bg.video_bad'), 'err'); return; } finally { busy(lab, false); }
      pUrl = URL.createObjectURL(ff.poster);
      const yes = await dialog({
        title: bi('bg.video'), wide: true,
        body: `${previewHtml(url, pUrl)}<p class="muted small">${bi('bg.video_size', { W: ff.w, H: ff.h, S: ff.sec, M: (f.size / 1048576).toFixed(1) })}</p><p class="muted small">${bi('bg.preview_note')}</p>`,
        actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('btn.save'), kind: 'primary', value: true }]
      });
      if (!yes) return;
      busy(lab, true);
      const b64 = await blobToB64(f), p64 = await blobToB64(ff.poster);
      const res = await writeWithPin('settings.bg.set', { slot: 'video', content_b64: b64, mime_type: 'video/mp4', poster_b64: p64 });
      if (!res.ok) { writeFail(res); return; }
      await rememberVideo({ rev: res.data.rev, b64, poster_b64: p64 });
      toast(bi('bg.video_saved'), 'ok');
      again();
    } finally { busy(lab, false); URL.revokeObjectURL(url); if (pUrl) URL.revokeObjectURL(pUrl); }
  });
  const rm = $('#bg-video-remove', view);
  if (rm) rm.addEventListener('click', async () => {
    const yes = await dialog({ title: bi('bg.video_remove'), body: `<p>${bi('bg.video_remove_q')}</p>`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('bg.video_remove'), kind: 'primary', value: true }] });
    if (!yes) return;
    const res = await writeWithPin('settings.bg.set', { slot: 'video', remove: true });
    if (!res.ok) { writeFail(res); return; }
    await rememberVideo(null);
    toast(bi('bg.video_removed'), 'ok');
    again();
  });
}

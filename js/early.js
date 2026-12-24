// Chạy trước khi vẽ trang (script thường trong <head>, d1.55): máy đang giữ video nền (Quản trị → Ảnh nền, js/bg.js) thì gắn lớp bg-video và màu
// nền của video ngay, để màn chờ và màn đăng nhập không chớp ảnh mặc định trong lúc js/bg.js đọc video từ IndexedDB của máy.
// Tiền tố bộ nhớ theo thư mục trang như storageNs (js/core.js): /CS/ → cs.bg_video, /CS-thu/ → cs_thu.bg_video.
(function () {
  try {
    var m = /^\/([^/]+)\//.exec(location.pathname || '');
    var seg = m ? m[1].toLowerCase().replace(/[^a-z0-9]+/g, '_') : '';
    var f = JSON.parse(localStorage.getItem((seg.indexOf('cs') === 0 ? seg : 'cs') + '.bg_video') || '{}') || {};
    if (!f.rev) return;
    var root = document.documentElement;
    root.classList.add('bg-video');
    if (f.top) root.style.setProperty('--bg-video-top', f.top);
    if (f.bottom) root.style.setProperty('--bg-video-bottom', f.bottom);
  } catch (e) { /* không có localStorage: dùng ảnh nền */ }
})();

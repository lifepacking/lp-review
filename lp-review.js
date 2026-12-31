/*!
 * LP Review Widget v1.0 — 라이프패킹 리뷰 위젯
 * 사용법:
 *   <div class="lp-review" data-type="badge"></div>    상품 상단 별점·리뷰수
 *   <span class="lp-review" data-type="count"></span>  리뷰 수 숫자만 (탭 제목 등)
 *   <div class="lp-review" data-type="product"></div>  상세 하단 리뷰 섹션
 *   <div class="lp-review" data-type="best"></div>     BEST 리뷰 슬라이드만
 *   <div class="lp-review" data-type="board"></div>    전체 리뷰 게시판
 *   + 스크립트 1줄: https://아이디.github.io/저장소/lp-review.js (defer)
 * 옵션: data-product="상품ID" (자동 인식 대신 지정), 스크립트 태그 data-base="데이터 경로"
 */
(function () {
  'use strict';
  if (window.LPReview && window.LPReview.__loaded) return;

  var SCRIPT = document.currentScript;
  var INLINE = window.LP_REVIEW_INLINE || null;
  var BASE = (INLINE && INLINE.base) ||
    (SCRIPT && SCRIPT.getAttribute('data-base')) ||
    (SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/[?#].*$/, '').replace(/[^\/]*$/, '') + 'data/' : 'data/');
  var BRAND = (SCRIPT && SCRIPT.getAttribute('data-color')) || '#FF681D';
  var PER_PAGE_PRODUCT = 10;
  var PER_PAGE_BOARD = 20;
  var NATIVE_BOARD = (SCRIPT && SCRIPT.getAttribute('data-native-board')) || '4';
  if (NATIVE_BOARD === 'off' || INLINE) NATIVE_BOARD = '';

  /* ---------------- 유틸 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmtDate(d) {
    if (!d) return '';
    var m = String(d).match(/(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/);
    if (!m) return String(d);
    return m[1] + '.' + ('0' + m[2]).slice(-2) + '.' + ('0' + m[3]).slice(-2);
  }
  function img(path) {
    if (!path) return '';
    if (/^(https?:)?\/\//.test(path) || /^data:/.test(path)) return path;
    if (path.charAt(0) === '/') return path;
    if (INLINE && INLINE.images && INLINE.images[path]) return INLINE.images[path];
    return BASE + path;
  }
  function stars(v, size) {
    var pct = Math.max(0, Math.min(100, (Number(v) || 0) / 5 * 100));
    return '<span class="lpr-stars' + (size ? ' lpr-stars-' + size : '') + '" aria-label="별점 ' + v + '점">' +
      '<span class="lpr-stars-bg">★★★★★</span><span class="lpr-stars-fg" style="width:' + pct + '%">★★★★★</span></span>';
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }

  /* ---------------- 데이터 ---------------- */
  var cache = {};
  function getJSON(path, v) {
    var key = path;
    if (cache[key]) return cache[key];
    cache[key] = fetch(BASE + path + '?v=' + v, { cache: 'no-cache' }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
    return cache[key];
  }
  function loadIndex() {
    if (INLINE) return Promise.resolve({ updated: 0, products: INLINE.products || [] });
    return getJSON('products.json', Math.floor(Date.now() / 300000)).then(function (d) {
      return d || { updated: 0, products: [] };
    });
  }
  function loadReviews(idx, pid) {
    if (INLINE) return Promise.resolve(((INLINE.reviews || {})[pid] || []).slice());
    return getJSON('reviews/' + pid + '.json', idx.updated || 0).then(function (d) { return d || []; });
  }
  /* 자사몰(카페24 게시판)에 고객이 직접 쓴 리뷰 */
  var nativeP = null;
  function textWithBreaks(node) {
    if (!node) return '';
    var c = node.cloneNode(true);
    [].forEach.call(c.querySelectorAll('br'), function (b) { b.replaceWith('\n'); });
    [].forEach.call(c.querySelectorAll('p,div,li'), function (b) { b.append('\n'); });
    return c.textContent.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  var nativeListP = null;
  function loadNativeList() {
    if (nativeListP) return nativeListP;
    if (!NATIVE_BOARD) return (nativeListP = Promise.resolve([]));
    var parse = function (h) { return new DOMParser().parseFromString(h, 'text/html'); };
    function getList(page, acc) {
      return fetch('/board/product/list.html?board_no=' + NATIVE_BOARD + '&page=' + page, { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; }).then(function (h) {
          var d = parse(h), found = 0;
          [].forEach.call(d.querySelectorAll('.xans-record-'), function (row) {
            var a = row.querySelector('a[href*="/article/"]'); if (!a) return;
            var pa = row.querySelector('a[href*="/product/"]');
            var pm = pa && (pa.getAttribute('href').match(/\/product\/[^\/]+\/(\d+)/) || pa.getAttribute('href').match(/product_no=(\d+)/));
            var star = row.querySelector('img[src*="star-rating"]');
            var sm = star && star.getAttribute('src').match(/rating(\d)/);
            var href = a.getAttribute('href').replace(/[?#].*$/, '');
            var am = href.match(/\/article\/[^\/]+\/\d+\/(\d+)/) || a.getAttribute('href').match(/[?&]no=(\d+)/);
            var aid = am ? am[1] : href;
            if (acc.some(function (x) { return x.aid === aid; })) return;
            found++;
            acc.push({ href: href, aid: aid, no: pm ? pm[1] : '', rating: sm ? +sm[1] : 5 });
          });
          if (found && page < 10) return getList(page + 1, acc);
          return acc;
        });
    }
    nativeListP = getList(1, []).catch(function () { return []; });
    return nativeListP;
  }
  function loadNative() {
    if (nativeP) return nativeP;
    if (!NATIVE_BOARD) return (nativeP = Promise.resolve([]));
    var KEY = 'lpr-native2-' + NATIVE_BOARD;
    try {
      var c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (c && Date.now() - c.t < 600000) return (nativeP = Promise.resolve(c.d));
    } catch (e) { }
    function parse(h) { return new DOMParser().parseFromString(h, 'text/html'); }
    nativeP = loadNativeList().then(function (rows) {
      var out = [], q = rows.slice(0, 80);
      function worker() {
        var row = q.shift(); if (!row) return Promise.resolve();
        return fetch(row.href, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (h) {
          var d = parse(h), m = d.querySelector('.xans-board-read') || d;
          var body = m.querySelector('.fr-view') || m.querySelector('.detail');
          var detail = m.querySelector('.detail') || body;
          var photos = [];
          if (detail) [].forEach.call(detail.querySelectorAll('img'), function (im) {
            var src = im.getAttribute('src') || '';
            if (src && !/icon|\.svg|ico_/i.test(src) && photos.indexOf(src) < 0) photos.push(src);
          });
          var name = m.querySelector('.name');
          var dt = m.querySelector('.txtNum');
          out.push({ cafe24No: row.no, r: {
            id: 'm' + row.aid, rating: row.rating, content: textWithBreaks(body).replace(/\s*\(\d{4}-\d{2}-\d{2}[^)]*에 등록된[^)]*\)\s*$/, ''),
            author: name ? name.textContent.replace(/\(ip:[^)]*\)/, '').trim() : '구매자',
            date: dt ? dt.textContent.trim().slice(0, 10) : '', option: '', photos: photos, source: 'mall'
          } });
        }).catch(function () { }).then(worker);
      }
      return Promise.all([worker(), worker(), worker(), worker()]).then(function () {
        try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d: out })); } catch (e) { }
        return out;
      });
    }).catch(function () { return []; });
    return nativeP;
  }
  function nativeFor(p, list) {
    var nos = (p.cafe24No || []).map(String);
    return list.filter(function (x) { return x.cafe24No && nos.indexOf(String(x.cafe24No)) > -1 && x.r.content; })
      .map(function (x) { return x.r; });
  }
  function writeUrl(p) {
    if (!NATIVE_BOARD) return '';
    var no = p && (p.cafe24No || [])[0];
    return '/board/product/write.html?board_no=' + NATIVE_BOARD + (no ? '&product_no=' + no : '');
  }
  function loadNativeQuick() {
    /* 자사몰 리뷰가 늦게 오면 기다리지 않고 먼저 보여줌 (다음 방문부터는 캐시) */
    return Promise.race([loadNative(), new Promise(function (r) { setTimeout(function () { r([]); }, 2500); })]);
  }
  function loadFor(idx, p) {
    return Promise.all([loadForData(idx, p), loadNativeQuick()]).then(function (res) {
      return res[0].concat(nativeFor(p, res[1]));
    });
  }
  function loadForData(idx, p) {
    if (p.virtual) return Promise.resolve([]);
    var ids = [p.id].concat(p.include || []);
    var byId = {};
    (idx.products || []).forEach(function (x) { byId[x.id] = x; });
    return Promise.all(ids.map(function (id) {
      return loadReviews(idx, id).then(function (l) {
        if (id === p.id) return l;
        var g = byId[id];
        return l.map(function (r) { var c = {}; for (var k in r) c[k] = r[k]; c.__group = g ? g.name : ''; return c; });
      });
    })).then(function (ls) { return [].concat.apply([], ls); });
  }
  function visible(list) {
    return list.filter(function (r) { return !r.hidden; });
  }
  function detectCafe24No() {
    if (window.iProductNo) return String(window.iProductNo);
    var h = location.href, m;
    if ((m = h.match(/[?&]product_no=(\d+)/))) return m[1];
    if ((m = location.pathname.match(/\/product\/[^\/]+\/(\d+)/))) return m[1];
    if ((m = location.pathname.match(/\/surl\/[pP]\/(\d+)/))) return m[1];
    return null;
  }
  function findProduct(idx, host) {
    var want = host.getAttribute('data-product');
    var list = idx.products || [];
    if (want) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === want || (list[i].cafe24No || []).map(String).indexOf(want) > -1) return list[i];
      }
      return null;
    }
    var no = detectCafe24No();
    if (no) {
      for (var j = 0; j < list.length; j++) {
        if ((list[j].cafe24No || []).map(String).indexOf(no) > -1) return list[j];
      }
    }
    if (INLINE && list[0]) return list[0];
    /* 관리자 도구에 등록 안 된 상품(부품 등)도 자사몰 리뷰는 보여줌 */
    if (no && !INLINE) return { id: '__c' + no, name: '', cafe24No: [no], virtual: true };
    return null;
  }
  function stats(list) {
    var dist = [0, 0, 0, 0, 0, 0], sum = 0;
    list.forEach(function (r) { var s = Math.round(Number(r.rating) || 0); if (s >= 1 && s <= 5) { dist[s]++; sum += s; } });
    var n = dist[1] + dist[2] + dist[3] + dist[4] + dist[5];
    return {
      count: list.length,
      avg: n ? Math.round(sum / n * 10) / 10 : 0,
      dist: dist,
      satisfy: n ? Math.round((dist[4] + dist[5]) / n * 100) : 0
    };
  }
  function sortList(list, mode) {
    var a = list.slice();
    var dateKey = function (r) { return String(r.date || ''); };
    if (mode === 'recommend') {
      a.sort(function (x, y) {
        return (y.best ? 1 : 0) - (x.best ? 1 : 0) ||
          ((y.photos || []).length ? 1 : 0) - ((x.photos || []).length ? 1 : 0) ||
          (Number(y.rating) || 0) - (Number(x.rating) || 0) ||
          Math.min(String(y.content || '').length, 200) - Math.min(String(x.content || '').length, 200) ||
          dateKey(y).localeCompare(dateKey(x));
      });
    } else if (mode === 'high') {
      a.sort(function (x, y) { return (y.rating || 0) - (x.rating || 0) || dateKey(y).localeCompare(dateKey(x)); });
    } else if (mode === 'low') {
      a.sort(function (x, y) { return (x.rating || 0) - (y.rating || 0) || dateKey(y).localeCompare(dateKey(x)); });
    } else {
      a.sort(function (x, y) { return dateKey(y).localeCompare(dateKey(x)) || String(y.id).localeCompare(String(x.id)); });
    }
    return a;
  }
  function bestList(list) {
    return list.filter(function (r) { return r.best; }).sort(function (x, y) {
      return (x.bestOrder || 999) - (y.bestOrder || 999) || String(y.date || '').localeCompare(String(x.date || ''));
    });
  }

  /* ---------------- 스타일 ---------------- */
  function injectCSS() {
    if (document.getElementById('lpr-style')) return;
    var c = BRAND;
    var css = '' +
      '.lpr,.lpr *,.lpr-modal,.lpr-modal *{box-sizing:border-box}' +
      '[data-lp-count]+[data-lp-count]{display:none!important}' +
      '.snap_review_count[data-lpr-done],.snap_review_count[data-lpr-done]+.snap_review_count{display:none!important}' +
      '.lpr-count{margin-left:3px}' +
      '.jsReviewCount{display:none!important}' +
      '.lpr{--lpr-c:' + c + ';--lpr-line:#e8e8e8;--lpr-sub:#8a8a8a;--lpr-txt:#222;color:var(--lpr-txt);font-size:14px;line-height:1.6;word-break:keep-all;overflow-wrap:break-word;text-align:left}' +
      '.lpr button{font-family:inherit;cursor:pointer}' +
      '.lpr img{max-width:none}' +
      '.lpr-stars{position:relative;display:inline-block;font-size:14px;line-height:1;letter-spacing:1px;white-space:nowrap;vertical-align:middle}' +
      '.lpr-stars-bg{color:#dcdcdc}.lpr-stars-fg{position:absolute;left:0;top:0;overflow:hidden;color:var(--lpr-c,' + c + ')}' +
      '.lpr-stars-lg{font-size:22px;letter-spacing:2px}.lpr-stars-sm{font-size:12px}' +
      /* 배지 */
      '.lpr-badge{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#222;text-decoration:none;cursor:pointer;padding:2px 0}' +
      '.lpr-badge b{font-weight:700}.lpr-badge i{font-style:normal;color:#ccc}.lpr-badge u{text-decoration:underline;text-underline-offset:3px}' +
      /* 섹션 공통 */
      '.lpr-h{font-size:20px;font-weight:800;letter-spacing:-.3px;margin:0 0 14px;display:flex;align-items:baseline;gap:8px}' +
      '.lpr-h small{font-size:13px;font-weight:400;color:var(--lpr-sub)}' +
      '.lpr-sec{margin:0 0 36px}' +
      '.lpr-write{margin-left:auto;align-self:center;display:inline-flex;align-items:center;height:36px;padding:0 18px;background:var(--lpr-c);color:#fff!important;font-size:13px;font-weight:700;border-radius:4px;text-decoration:none!important;letter-spacing:0}' +
      '.lpr-write:hover{filter:brightness(.95)}' +
      '.lpr-emptybox{border:1px solid var(--lpr-line);border-top:2px solid #222;padding:40px 20px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px}' +
      '.lpr-emptybox b{font-size:16px}.lpr-emptybox span{font-size:13px;color:var(--lpr-sub)}.lpr-emptybox .lpr-write{margin:10px 0 0}' +
      /* 캐러셀 */
      '.lpr-car{position:relative}' +
      '.lpr-track{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:2px}' +
      '.lpr-track::-webkit-scrollbar{display:none}' +
      '.lpr-track>.lpr-card{flex:0 0 calc((100% - 42px)/4);scroll-snap-align:start}' +
      '.lpr-arrow{position:absolute;top:38%;transform:translateY(-50%);width:40px;height:40px;border-radius:50%;border:1px solid var(--lpr-line);background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.08);font-size:18px;line-height:1;color:#333;z-index:2;display:flex;align-items:center;justify-content:center}' +
      '.lpr-arrow:hover{border-color:var(--lpr-c);color:var(--lpr-c)}' +
      '.lpr-arrow.prev{left:-20px}.lpr-arrow.next{right:-20px}' +
      /* 카드 */
      '.lpr-card{border:1px solid var(--lpr-line);background:#fff;display:flex;flex-direction:column;cursor:pointer;transition:box-shadow .15s;min-width:0}' +
      '.lpr-card:hover{box-shadow:0 4px 16px rgba(0,0,0,.08)}' +
      '.lpr-card-img{position:relative;aspect-ratio:1/1;background:#f5f5f5;overflow:hidden}' +
      '.lpr-card-img img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.lpr-card-img .lpr-multi{position:absolute;right:8px;top:8px;background:rgba(0,0,0,.55);color:#fff;font-size:11px;border-radius:10px;padding:1px 7px}' +
      '.lpr-card-img .lpr-tag{position:absolute;left:8px;top:8px}' +
      '.lpr-card-body{padding:12px 12px 10px;flex:1;display:flex;flex-direction:column;gap:5px}' +
      '.lpr-card-text{font-size:13px;color:#333;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.9em;line-height:1.45}' +
      '.lpr-card-meta{font-size:11px;color:var(--lpr-sub)}' +
      '.lpr-card-prod{display:flex;align-items:center;gap:8px;border-top:1px solid var(--lpr-line);padding:8px 10px;min-width:0}' +
      '.lpr-card-prod img{width:34px;height:34px;object-fit:cover;flex:0 0 34px;background:#f5f5f5}' +
      '.lpr-card-prod div{min-width:0;flex:1}' +
      '.lpr-card-prod p{margin:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.lpr-card-prod span{font-size:11px;color:var(--lpr-sub)}.lpr-card-prod em{font-style:normal;color:var(--lpr-c);margin-left:2px}' +
      '.lpr-tag{display:inline-block;background:var(--lpr-c);color:#fff;font-size:10px;font-weight:700;letter-spacing:.5px;padding:2px 6px;border-radius:2px;line-height:1.4;vertical-align:middle}' +
      /* 요약 */
      '.lpr-summary{display:grid;grid-template-columns:200px 1fr 300px;border:1px solid var(--lpr-line);border-top:2px solid #222}' +
      '.lpr-summary>div{padding:24px}' +
      '.lpr-score{text-align:center;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px;border-right:1px solid var(--lpr-line)}' +
      '.lpr-avg{font-size:46px;font-weight:800;line-height:1;letter-spacing:-1px}' +
      '.lpr-score p{margin:0;font-size:12px;color:var(--lpr-sub)}' +
      '.lpr-bars{display:flex;flex-direction:column;justify-content:center;gap:7px;border-right:1px solid var(--lpr-line)}' +
      '.lpr-bar{display:grid;grid-template-columns:36px 1fr 52px;align-items:center;gap:10px;font-size:12px;color:#555;background:none;border:0;padding:0;text-align:left}' +
      '.lpr-bar:hover span:first-child,.lpr-bar.on span:first-child{color:var(--lpr-c);font-weight:700}' +
      '.lpr-bar-track{height:8px;background:#f0f0f0;border-radius:4px;overflow:hidden}' +
      '.lpr-bar-fill{height:100%;background:var(--lpr-c);border-radius:4px}' +
      '.lpr-bar span:last-child{text-align:right;color:var(--lpr-sub)}' +
      '.lpr-photos{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;align-content:center}' +
      '.lpr-photos button{position:relative;aspect-ratio:1/1;padding:0;border:0;background:#f5f5f5;overflow:hidden}' +
      '.lpr-photos img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.lpr-photos .lpr-more{position:absolute;inset:0;background:rgba(0,0,0,.55);color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center}' +
      '.lpr-photos-empty{font-size:12px;color:var(--lpr-sub);text-align:center;grid-column:1/-1}' +
      '.lpr-satisfy{border:1px solid var(--lpr-line);border-top:0;padding:12px 24px;font-size:13px;background:#fafafa}' +
      '.lpr-satisfy b{color:var(--lpr-c)}' +
      /* 툴바 */
      '.lpr-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:28px 0 0;padding:0 0 12px;border-bottom:2px solid #222}' +
      '.lpr-sorts{display:flex;gap:2px;flex-wrap:wrap}' +
      '.lpr-sorts button{background:none;border:0;padding:4px 10px;font-size:14px;color:#999;position:relative}' +
      '.lpr-sorts button+button:before{content:"";position:absolute;left:-1px;top:9px;width:1px;height:12px;background:#ddd}' +
      '.lpr-sorts button.on{color:#222;font-weight:700}' +
      '.lpr-sorts button.on:after{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--lpr-c);margin-left:4px;vertical-align:top;margin-top:4px}' +
      '.lpr-filters{display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
      '.lpr-chk{display:inline-flex;align-items:center;gap:5px;font-size:13px;color:#444;cursor:pointer;user-select:none}' +
      '.lpr-chk input{accent-color:var(--lpr-c);width:15px;height:15px;margin:0}' +
      '.lpr-sel{height:32px;border:1px solid #ddd;background:#fff;padding:0 26px 0 10px;font-size:13px;color:#333;font-family:inherit;border-radius:0;-webkit-appearance:none;appearance:none;background-image:url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'10\' height=\'6\'><path d=\'M0 0l5 6 5-6z\' fill=\'%23999\'/></svg>");background-repeat:no-repeat;background-position:right 9px center}' +
      /* 목록 */
      '.lpr-list{list-style:none;margin:0;padding:0}' +
      '.lpr-item{display:grid;grid-template-columns:1fr 140px;gap:20px;padding:22px 4px;border-bottom:1px solid var(--lpr-line)}' +
      '.lpr-item-main{min-width:0}' +
      '.lpr-item-head{display:flex;align-items:center;gap:8px;margin-bottom:6px}' +
      '.lpr-opt{font-size:12px;color:var(--lpr-sub);margin-bottom:6px}' +
      '.lpr-text{font-size:14px;color:#222;white-space:pre-line;line-height:1.65}' +
      '.lpr-text.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
      '.lpr-readmore{background:none;border:0;padding:4px 0 0;font-size:12px;color:var(--lpr-sub);text-decoration:underline;text-underline-offset:2px}' +
      '.lpr-thumbs{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}' +
      '.lpr-thumbs button{width:84px;height:84px;padding:0;border:1px solid var(--lpr-line);background:#f5f5f5;overflow:hidden}' +
      '.lpr-thumbs img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.lpr-item-side{text-align:right;font-size:12px;color:var(--lpr-sub);line-height:1.7}' +
      '.lpr-item-side b{display:block;color:#444;font-weight:500}' +
      '.lpr-empty{padding:60px 0;text-align:center;color:var(--lpr-sub);font-size:14px;border-bottom:1px solid var(--lpr-line)}' +
      /* 페이저 */
      '.lpr-pager{display:flex;justify-content:center;align-items:center;gap:2px;margin:28px 0 0;flex-wrap:wrap}' +
      '.lpr-pager button{min-width:30px;height:30px;padding:0 6px;border:0;background:none;font-size:13px;color:#555}' +
      '.lpr-pager button.on{background:#222;color:#fff;font-weight:700}' +
      '.lpr-pager button:disabled{color:#ccc;cursor:default}' +
      '.lpr-pager button.txt{font-size:12px;color:#999}' +
      /* 게시판 */
      '.lpr-tabs{display:flex;border-bottom:1px solid #222;margin:0 0 18px}' +
      '.lpr-tabs button{width:170px;max-width:50%;height:46px;border:1px solid #ddd;border-bottom:0;background:#fafafa;font-size:14px;color:#999;margin-right:-1px}' +
      '.lpr-tabs button.on{background:#fff;color:#222;font-weight:700;border-color:#222;border-top:2px solid var(--lpr-c);position:relative;top:1px}' +
      '.lpr-boardbar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0 0 14px;flex-wrap:wrap}' +
      '.lpr-boardbar .lpr-total{font-size:13px;color:#666}.lpr-boardbar .lpr-total b{color:var(--lpr-c)}' +
      '.lpr-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}' +
      '.lpr-board-list .lpr-item{grid-template-columns:96px 1fr 140px}' +
      '.lpr-board-list .lpr-pthumb{width:96px;height:96px;object-fit:cover;background:#f5f5f5;display:block;border:1px solid var(--lpr-line)}' +
      '.lpr-board-list .lpr-pname{font-size:12px;color:var(--lpr-sub);margin-bottom:4px}' +
      '.lpr-loading{padding:40px 0;text-align:center;color:#aaa;font-size:13px}' +
      /* 모달 */
      '.lpr-modal{--lpr-c:' + c + ';position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:20px;word-break:keep-all;font-size:14px;line-height:1.6;color:#222;text-align:left}' +
      '.lpr-modal button{font-family:inherit;cursor:pointer}' +
      '.lpr-mbox{background:#fff;width:100%;max-width:960px;max-height:90vh;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);position:relative;overflow:hidden}' +
      '.lpr-mbox.noimg{grid-template-columns:1fr;max-width:560px}' +
      '.lpr-mclose{position:absolute;right:10px;top:8px;width:36px;height:36px;border:0;background:none;font-size:26px;line-height:1;color:#333;z-index:3}' +
      '.lpr-mview{background:#111;position:relative;display:flex;flex-direction:column;min-height:0}' +
      '.lpr-mimg{flex:1;display:flex;align-items:center;justify-content:center;min-height:300px;max-height:calc(90vh - 76px)}' +
      '.lpr-mimg img{max-width:100%;max-height:calc(90vh - 76px);object-fit:contain;display:block}' +
      '.lpr-mnav{position:absolute;top:calc(50% - 38px);transform:translateY(-50%);width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,.85);font-size:18px;color:#222}' +
      '.lpr-mnav.prev{left:10px}.lpr-mnav.next{right:10px}' +
      '.lpr-mstrip{display:flex;gap:4px;padding:8px;overflow-x:auto;background:#111;height:76px}' +
      '.lpr-mstrip button{flex:0 0 60px;height:60px;padding:0;border:2px solid transparent;background:#333;opacity:.55}' +
      '.lpr-mstrip button.on{border-color:var(--lpr-c);opacity:1}' +
      '.lpr-mstrip img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.lpr-minfo{padding:28px 24px 24px;overflow-y:auto;max-height:90vh}' +
      '.lpr-minfo .lpr-mhead{display:flex;align-items:center;gap:8px;margin-bottom:8px}' +
      '.lpr-minfo .lpr-mmeta{font-size:12px;color:#8a8a8a;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid #eee}' +
      '.lpr-minfo .lpr-mtext{white-space:pre-line;font-size:14px;line-height:1.75}' +
      '.lpr-minfo .lpr-mprod{display:flex;gap:10px;align-items:center;margin-top:20px;padding:10px;background:#fafafa;text-decoration:none;color:#222}' +
      '.lpr-minfo .lpr-mprod img{width:48px;height:48px;object-fit:cover}' +
      '.lpr-minfo .lpr-mprod p{margin:0;font-size:13px}' +
      '.lpr-gallery{background:#fff;width:100%;max-width:960px;max-height:90vh;overflow-y:auto;padding:24px;position:relative}' +
      '.lpr-gallery h3{margin:0 0 16px;font-size:18px}' +
      '.lpr-ggrid{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}' +
      '.lpr-ggrid button{aspect-ratio:1/1;padding:0;border:0;background:#f5f5f5;overflow:hidden}' +
      '.lpr-ggrid img{width:100%;height:100%;object-fit:cover;display:block}' +
      /* 반응형 */
      '@media (max-width:900px){' +
      '.lpr-summary{grid-template-columns:150px 1fr}.lpr-photos{grid-column:1/-1;border-top:1px solid var(--lpr-line);grid-template-columns:repeat(6,1fr)}' +
      '.lpr-bars{border-right:0}.lpr-track>.lpr-card{flex-basis:calc((100% - 28px)/3)}.lpr-grid{grid-template-columns:repeat(3,1fr)}' +
      '.lpr-arrow.prev{left:4px}.lpr-arrow.next{right:4px}}' +
      '@media (max-width:600px){' +
      '.lpr-summary{grid-template-columns:1fr}.lpr-summary>div{padding:18px}' +
      '.lpr-score{border-right:0;border-bottom:1px solid var(--lpr-line);flex-direction:row;gap:12px}.lpr-avg{font-size:36px}' +
      '.lpr-photos{grid-template-columns:repeat(4,1fr)}' +
      '.lpr-track>.lpr-card{flex-basis:72%}.lpr-grid{grid-template-columns:repeat(2,1fr);gap:8px}' +
      '.lpr-arrow{display:none}' +
      '.lpr-item{grid-template-columns:1fr;gap:6px;padding:18px 2px}.lpr-item-side{text-align:left;order:-1;display:flex;gap:8px}.lpr-item-side b{display:inline}' +
      '.lpr-board-list .lpr-item{grid-template-columns:64px 1fr}.lpr-board-list .lpr-pthumb{width:64px;height:64px}.lpr-board-list .lpr-item-side{grid-column:1/-1}' +
      '.lpr-thumbs button{width:72px;height:72px}' +
      '.lpr-modal{padding:0}.lpr-mbox{grid-template-columns:1fr;max-height:100vh;height:100%;overflow-y:auto;display:block}' +
      '.lpr-mimg{min-height:0;max-height:none}.lpr-mimg img{max-height:60vh}.lpr-minfo{max-height:none}' +
      '.lpr-mclose{color:#fff;background:rgba(0,0,0,.4);border-radius:50%}.lpr-mbox.noimg .lpr-mclose{color:#333;background:none}' +
      '.lpr-ggrid{grid-template-columns:repeat(3,1fr)}.lpr-gallery{max-height:100vh;height:100%}' +
      '.lpr-h{font-size:18px}}';
    var s = document.createElement('style');
    s.id = 'lpr-style';
    s.textContent = css;
    document.head.appendChild(s);
  }

  /* ---------------- 모달 ---------------- */
  var modalEl = null, modalKey = null;
  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; document.documentElement.style.overflow = ''; }
    if (modalKey) { document.removeEventListener('keydown', modalKey); modalKey = null; }
  }
  function openModalShell(inner) {
    closeModal();
    modalEl = el('<div class="lpr-modal" role="dialog" aria-modal="true"></div>');
    modalEl.appendChild(inner);
    modalEl.addEventListener('click', function (e) { if (e.target === modalEl) closeModal(); });
    document.body.appendChild(modalEl);
    document.documentElement.style.overflow = 'hidden';
    return modalEl;
  }
  function openReview(r, product, startIdx, onNav) {
    var photos = r.photos || [];
    var i = startIdx || 0;
    var hasImg = photos.length > 0;
    var box = el('<div class="lpr-mbox' + (hasImg ? '' : ' noimg') + '"></div>');
    var html = '<button class="lpr-mclose" aria-label="닫기">×</button>';
    if (hasImg) {
      html += '<div class="lpr-mview"><div class="lpr-mimg"><img alt="리뷰 사진" referrerpolicy="no-referrer"></div>' +
        (photos.length > 1 ? '<button class="lpr-mnav prev" aria-label="이전 사진">‹</button><button class="lpr-mnav next" aria-label="다음 사진">›</button>' : '') +
        '<div class="lpr-mstrip">' + photos.map(function (p, k) {
          return '<button data-k="' + k + '"><img referrerpolicy="no-referrer" src="' + esc(img(p)) + '" alt="" loading="lazy"></button>';
        }).join('') + '</div></div>';
    }
    html += '<div class="lpr-minfo"><div class="lpr-mhead">' + stars(r.rating) + (r.best ? ' <span class="lpr-tag">BEST</span>' : '') + '</div>' +
      '<div class="lpr-mmeta">' + esc(r.author || '구매자') + ' · ' + fmtDate(r.date) + (r.__group ? '<br>' + esc(r.__group) + ' 구매 고객 리뷰' : '') + (r.option ? '<br>옵션: ' + esc(r.option) : '') + '</div>' +
      '<div class="lpr-mtext">' + esc(r.content) + '</div>' +
      (product ? '<a class="lpr-mprod"' + (product.url ? ' href="' + esc(product.url) + '"' : '') + '>' +
        (product.thumb ? '<img referrerpolicy="no-referrer" src="' + esc(img(product.thumb)) + '" alt="">' : '') + '<p>' + esc(product.name) + '</p></a>' : '') +
      '</div>';
    box.innerHTML = html;
    function show(k) {
      if (!hasImg) return;
      i = (k + photos.length) % photos.length;
      box.querySelector('.lpr-mimg img').src = img(photos[i]);
      [].forEach.call(box.querySelectorAll('.lpr-mstrip button'), function (b, n) { b.classList.toggle('on', n === i); });
    }
    box.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.classList.contains('lpr-mclose')) closeModal();
      else if (t.classList.contains('prev')) show(i - 1);
      else if (t.classList.contains('next')) show(i + 1);
      else if (t.hasAttribute('data-k')) show(+t.getAttribute('data-k'));
    });
    openModalShell(box);
    show(i);
    modalKey = function (e) {
      if (e.key === 'Escape') closeModal();
      else if (e.key === 'ArrowLeft') show(i - 1);
      else if (e.key === 'ArrowRight') show(i + 1);
    };
    document.addEventListener('keydown', modalKey);
  }
  function openGallery(list, productOf) {
    var items = [];
    list.forEach(function (r) { (r.photos || []).forEach(function (p, k) { items.push({ r: r, k: k, p: p }); }); });
    var box = el('<div class="lpr-gallery"><button class="lpr-mclose" aria-label="닫기">×</button><h3>포토 리뷰 모아보기 <small style="color:#999;font-weight:400">' + fmtNum(items.length) + '장</small></h3><div class="lpr-ggrid"></div></div>');
    box.querySelector('.lpr-ggrid').innerHTML = items.map(function (it, n) {
      return '<button data-n="' + n + '"><img referrerpolicy="no-referrer" src="' + esc(img(it.p)) + '" alt="" loading="lazy"></button>';
    }).join('');
    box.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.classList.contains('lpr-mclose')) return closeModal();
      var it = items[+t.getAttribute('data-n')];
      if (it) openReview(it.r, productOf(it.r), it.k);
    });
    openModalShell(box);
    modalKey = function (e) { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', modalKey);
  }

  /* ---------------- 공통 조각 ---------------- */
  function cardHTML(r, product, n, showProduct, productStats) {
    var cover = (r.photos && r.photos[0]) || (product && product.thumb) || '';
    var html = '<div class="lpr-card" data-n="' + n + '"><div class="lpr-card-img">' +
      (cover ? '<img referrerpolicy="no-referrer" src="' + esc(img(cover)) + '" alt="" loading="lazy">' : '') +
      (r.best ? '<span class="lpr-tag">BEST</span>' : '') +
      ((r.photos || []).length > 1 ? '<span class="lpr-multi">+' + (r.photos.length - 1) + '</span>' : '') +
      '</div><div class="lpr-card-body">' + stars(r.rating, 'sm') +
      '<div class="lpr-card-text">' + esc(r.content) + '</div>' +
      '<div class="lpr-card-meta">' + esc(r.author || '구매자') + ' · ' + fmtDate(r.date) + '</div></div>';
    if (showProduct && product) {
      var st = productStats[product.id] || { avg: 0, count: 0 };
      html += '<div class="lpr-card-prod">' + (product.thumb ? '<img referrerpolicy="no-referrer" src="' + esc(img(product.thumb)) + '" alt="" loading="lazy">' : '') +
        '<div><p>' + esc(product.name) + '</p><span>평점<em>' + st.avg.toFixed(1) + '</em>&nbsp;&nbsp;리뷰<em>' + fmtNum(st.count) + '</em></span></div></div>';
    }
    return html + '</div>';
  }
  function carousel(list, productOf, showProduct, productStats) {
    var wrap = el('<div class="lpr-car"><div class="lpr-track"></div><button class="lpr-arrow prev" aria-label="이전">‹</button><button class="lpr-arrow next" aria-label="다음">›</button></div>');
    var track = wrap.querySelector('.lpr-track');
    track.innerHTML = list.map(function (r, n) { return cardHTML(r, productOf(r), n, showProduct, productStats); }).join('');
    function upd() {
      var max = track.scrollWidth - track.clientWidth - 2;
      wrap.querySelector('.prev').style.visibility = track.scrollLeft > 2 ? 'visible' : 'hidden';
      wrap.querySelector('.next').style.visibility = track.scrollLeft < max ? 'visible' : 'hidden';
    }
    wrap.addEventListener('click', function (e) {
      var a = e.target.closest('.lpr-arrow');
      if (a) { track.scrollBy({ left: (a.classList.contains('prev') ? -1 : 1) * track.clientWidth, behavior: 'smooth' }); return; }
      var c = e.target.closest('.lpr-card');
      if (c) { var r = list[+c.getAttribute('data-n')]; openReview(r, productOf(r), 0); }
    });
    track.addEventListener('scroll', upd, { passive: true });
    setTimeout(upd, 50);
    window.addEventListener('resize', upd);
    return wrap;
  }
  function pager(total, per, page, onGo) {
    var pages = Math.max(1, Math.ceil(total / per));
    var wrap = el('<div class="lpr-pager"></div>');
    if (pages <= 1) return wrap;
    var start = Math.floor((page - 1) / 10) * 10 + 1, end = Math.min(pages, start + 9);
    var h = '<button class="txt" data-p="1"' + (page === 1 ? ' disabled' : '') + '>처음</button>' +
      '<button data-p="' + Math.max(1, start - 1) + '"' + (start === 1 ? ' disabled' : '') + ' aria-label="이전">‹</button>';
    for (var p = start; p <= end; p++) h += '<button data-p="' + p + '"' + (p === page ? ' class="on"' : '') + '>' + p + '</button>';
    h += '<button data-p="' + Math.min(pages, end + 1) + '"' + (end === pages ? ' disabled' : '') + ' aria-label="다음">›</button>' +
      '<button class="txt" data-p="' + pages + '"' + (page === pages ? ' disabled' : '') + '>마지막</button>';
    wrap.innerHTML = h;
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-p]'); if (b && !b.disabled) onGo(+b.getAttribute('data-p'));
    });
    return wrap;
  }
  function itemHTML(r, n, product, withProduct) {
    var long = String(r.content || '').length > 140 || (String(r.content || '').match(/\n/g) || []).length > 2;
    var h = '<li class="lpr-item" data-n="' + n + '">';
    if (withProduct) {
      var cover = (r.photos && r.photos[0]) || (product && product.thumb) || '';
      h += '<div>' + (cover ? '<img class="lpr-pthumb" src="' + esc(img(cover)) + '" alt="" loading="lazy" data-k="0">' : '') + '</div>';
    }
    h += '<div class="lpr-item-main">' +
      (withProduct && product ? '<div class="lpr-pname">' + esc(product.name) + '</div>' : '') +
      '<div class="lpr-item-head">' + stars(r.rating) + (r.best ? '<span class="lpr-tag">BEST</span>' : '') + '</div>' +
      (r.__group ? '<div class="lpr-opt">' + esc(r.__group) + ' 구매 고객 리뷰</div>' : '') +
      (r.option ? '<div class="lpr-opt">옵션: ' + esc(r.option) + '</div>' : '') +
      '<div class="lpr-text' + (long ? ' clamp' : '') + '">' + esc(r.content) + '</div>' +
      (long ? '<button class="lpr-readmore">더보기</button>' : '');
    if (!withProduct && r.photos && r.photos.length) {
      h += '<div class="lpr-thumbs">' + r.photos.map(function (p, k) {
        return '<button data-k="' + k + '" aria-label="사진 크게 보기"><img referrerpolicy="no-referrer" src="' + esc(img(p)) + '" alt="" loading="lazy"></button>';
      }).join('') + '</div>';
    }
    h += '</div><div class="lpr-item-side"><b>' + esc(r.author || '구매자') + '</b><span>' + fmtDate(r.date) + '</span></div></li>';
    return h;
  }
  function bindList(ul, getList, productOf) {
    ul.addEventListener('click', function (e) {
      var li = e.target.closest('.lpr-item'); if (!li) return;
      var r = getList()[+li.getAttribute('data-n')]; if (!r) return;
      var rm = e.target.closest('.lpr-readmore');
      if (rm) {
        var t = li.querySelector('.lpr-text');
        var open = t.classList.toggle('clamp');
        rm.textContent = open ? '더보기' : '접기';
        return;
      }
      var k = e.target.closest('[data-k]');
      if (k) openReview(r, productOf(r), +k.getAttribute('data-k'));
    });
  }

  /* ---------------- 렌더러 ---------------- */
  function renderBadge(host, idx) {
    var p = findProduct(idx, host);
    if (!p) { host.innerHTML = ''; return Promise.resolve(); }
    return loadFor(idx, p).then(function (list) {
      var st = stats(visible(list));
      if (!st.count) { host.innerHTML = ''; return; }
      host.innerHTML = '<a class="lpr-badge" role="button">' + stars(st.avg) + '<b>' + st.avg.toFixed(1) + '</b><i>|</i><u>리뷰 ' + fmtNum(st.count) + '</u></a>';
      host.classList.add('lpr');
      host.firstChild.addEventListener('click', function (e) {
        e.preventDefault();
        var target = document.querySelector(host.getAttribute('data-target') || '.lp-review[data-type="product"]');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }
  function renderCount(host, idx) {
    var p = findProduct(idx, host);
    if (!p) { host.textContent = '0'; return Promise.resolve(); }
    return loadFor(idx, p).then(function (list) { host.textContent = fmtNum(visible(list).length); });
  }
  function moveIntoReviewTab(host) {
    /* 스킨 기본 '리뷰' 탭(#prd-review)의 카페24 자체 요약(리뷰 개수 등)을 숨기고 우리 위젯을 그 자리로 옮긴다 */
    var tab = document.getElementById('prd-review');
    if (INLINE || !tab || tab.contains(host)) return;
    [].forEach.call(tab.children, function (c) {
      if (!/section-title/.test(c.className || '')) c.style.display = 'none';
    });
    tab.appendChild(host);
  }
  function renderProduct(host, idx) {
    moveIntoReviewTab(host);
    var p = findProduct(idx, host);
    host.classList.add('lpr');
    if (!p) { host.innerHTML = ''; return Promise.resolve(); }
    host.innerHTML = '<div class="lpr-loading">리뷰를 불러오는 중…</div>';
    return loadFor(idx, p).then(function (raw) {
      var all = visible(raw);
      var st = stats(all);
      var productOf = function () { return null; };
      var state = { sort: 'recent', photo: false, rating: 0, page: 1 };
      host.innerHTML = '';

      if (!all.length) {
        var wu0 = writeUrl(p);
        host.appendChild(el('<div class="lpr-emptybox"><b>아직 등록된 리뷰가 없어요</b><span>구매하신 고객님의 첫 리뷰를 기다리고 있어요.</span>' +
          (wu0 ? '<a class="lpr-write" href="' + esc(wu0) + '">리뷰 쓰기</a>' : '') + '</div>'));
        return;
      }
      var best = bestList(all);
      if (best.length) {
        var sec = el('<div class="lpr-sec"><h3 class="lpr-h">BEST REVIEW <small>고객님들의 소중한 리뷰</small></h3></div>');
        sec.appendChild(carousel(best, productOf, false, {}));
        host.appendChild(sec);
      }

      var photoReviews = all.filter(function (r) { return r.photos && r.photos.length; });
      photoReviews = sortList(photoReviews, 'recommend');
      var thumbs = [];
      photoReviews.forEach(function (r) { r.photos.forEach(function (ph, k) { thumbs.push({ r: r, k: k, p: ph }); }); });
      var wu = writeUrl(p);
      var head = el('<h3 class="lpr-h">리뷰 <small>' + fmtNum(st.count) + '개</small>' + (wu ? '<a class="lpr-write" href="' + esc(wu) + '">리뷰 쓰기</a>' : '') + '</h3>');
      host.appendChild(head);
      var sum = el('<div class="lpr-summary"></div>');
      var bars = '';
      for (var s = 5; s >= 1; s--) {
        var pct = st.count ? st.dist[s] / st.count * 100 : 0;
        bars += '<button class="lpr-bar" data-s="' + s + '"><span>' + s + '점</span><span class="lpr-bar-track"><span class="lpr-bar-fill" style="display:block;width:' + pct + '%"></span></span><span>' + fmtNum(st.dist[s]) + '</span></button>';
      }
      var show = thumbs.slice(0, 8);
      sum.innerHTML = '<div class="lpr-score"><div class="lpr-avg">' + st.avg.toFixed(1) + '</div>' + stars(st.avg, 'lg') + '<p>리뷰 ' + fmtNum(st.count) + '개</p></div>' +
        '<div class="lpr-bars">' + bars + '</div>' +
        '<div class="lpr-photos">' + (show.length ? show.map(function (t, n) {
          var last = n === show.length - 1 && thumbs.length > show.length;
          return '<button data-t="' + n + '"><img referrerpolicy="no-referrer" src="' + esc(img(t.p)) + '" alt="" loading="lazy">' + (last ? '<span class="lpr-more">+' + fmtNum(thumbs.length - show.length + 1) + '</span>' : '') + '</button>';
        }).join('') : '<div class="lpr-photos-empty">아직 포토 리뷰가 없어요</div>') + '</div>';
      host.appendChild(sum);
      if (st.count) host.appendChild(el('<div class="lpr-satisfy">구매 고객의 <b>' + st.satisfy + '%</b>가 4점 이상으로 만족한 상품이에요</div>'));

      var bar = el('<div class="lpr-toolbar"><div class="lpr-sorts">' +
        '<button data-sort="recent" class="on">최신순</button><button data-sort="recommend">추천순</button><button data-sort="high">평점 높은순</button><button data-sort="low">평점 낮은순</button></div>' +
        '<div class="lpr-filters"><label class="lpr-chk"><input type="checkbox" class="lpr-f-photo">포토리뷰만</label>' +
        '<select class="lpr-sel lpr-f-rating" aria-label="별점 필터"><option value="0">전체 별점</option><option value="5">5점</option><option value="4">4점</option><option value="3">3점</option><option value="2">2점</option><option value="1">1점</option></select></div></div>');
      host.appendChild(bar);
      var ul = el('<ul class="lpr-list"></ul>');
      host.appendChild(ul);
      var pgWrap = el('<div></div>');
      host.appendChild(pgWrap);
      var current = [];
      function draw(scroll) {
        var list = all.filter(function (r) {
          return (!state.photo || (r.photos && r.photos.length)) && (!state.rating || Math.round(r.rating) === state.rating);
        });
        list = sortList(list, state.sort);
        current = list.slice((state.page - 1) * PER_PAGE_PRODUCT, state.page * PER_PAGE_PRODUCT);
        ul.innerHTML = current.length ? current.map(function (r, n) { return itemHTML(r, n, null, false); }).join('') :
          '<li class="lpr-empty">조건에 맞는 리뷰가 없어요</li>';
        pgWrap.innerHTML = '';
        pgWrap.appendChild(pager(list.length, PER_PAGE_PRODUCT, state.page, function (pg) { state.page = pg; draw(true); }));
        [].forEach.call(bar.querySelectorAll('[data-sort]'), function (b) { b.classList.toggle('on', b.getAttribute('data-sort') === state.sort); });
        [].forEach.call(sum.querySelectorAll('.lpr-bar'), function (b) { b.classList.toggle('on', +b.getAttribute('data-s') === state.rating); });
        bar.querySelector('.lpr-f-rating').value = String(state.rating);
        if (scroll) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      bindList(ul, function () { return current; }, productOf);
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-sort]'); if (!b) return;
        state.sort = b.getAttribute('data-sort'); state.page = 1; draw();
      });
      bar.querySelector('.lpr-f-photo').addEventListener('change', function (e) { state.photo = e.target.checked; state.page = 1; draw(); });
      bar.querySelector('.lpr-f-rating').addEventListener('change', function (e) { state.rating = +e.target.value; state.page = 1; draw(); });
      sum.addEventListener('click', function (e) {
        var b = e.target.closest('.lpr-bar');
        if (b) { var v = +b.getAttribute('data-s'); state.rating = state.rating === v ? 0 : v; state.page = 1; draw(true); return; }
        var t = e.target.closest('[data-t]');
        if (t) {
          var n = +t.getAttribute('data-t');
          if (t.querySelector('.lpr-more')) openGallery(photoReviews, productOf);
          else openReview(thumbs[n].r, null, thumbs[n].k);
        }
      });
      draw();
    });
  }
  function productByNo(idx, no) {
    var list = idx.products || [];
    for (var i = 0; i < list.length; i++) if ((list[i].cafe24No || []).map(String).indexOf(String(no)) > -1) return list[i];
    return null;
  }
  function renderListCounts(idx, onlyNew) {
    /* 스냅리뷰 숫자 칸(snap_item_id)은 건드리지 않고 숨긴 뒤, 바로 옆에 우리 숫자 칸을 한 번만 만든다.
       (스냅 스크립트가 칸을 다시 만들어도 중복되지 않음) */
    [].forEach.call(document.querySelectorAll('.snap_review_count[snap_item_id]:not([data-lpr-done])'), function (sn) {
      var no = sn.getAttribute('snap_item_id');
      sn.setAttribute('data-lpr-done', '1');
      sn.style.display = 'none';
      var par = sn.parentNode;
      if (par && !par.querySelector('[data-lp-count="' + no + '"]')) {
        var mine = document.createElement('span');
        mine.setAttribute('data-lp-count', no);
        mine.className = 'lpr-count';
        sn.parentNode.insertBefore(mine, sn.nextSibling);
      }
    });
    /* 카페24 기본 상품목록의 '리뷰 : N' 항목(li.review_cnt) — 숫자 칸을 우리 숫자로 교체 */
    [].forEach.call(document.querySelectorAll('li.review_cnt:not([data-lpr-done])'), function (li) {
      var box = li.closest ? li.closest('[id^="anchorBoxId_"]') : null;
      var m = box && box.id.match(/anchorBoxId_(\d+)/);
      if (!m) return;
      li.setAttribute('data-lpr-done', '1');
      var sp = li.querySelectorAll('span'); var num = sp[sp.length - 1];
      if (!num || num.closest('strong')) return;
      num.setAttribute('data-lp-count', m[1]);
    });
    if (onlyNew === 'mark') return;
    var els = document.querySelectorAll('[data-lp-count]:not([data-lpr-set])');
    if (!els.length) return;
    var need = {};
    [].forEach.call(els, function (e) { var no = e.getAttribute('data-lp-count'); if (no) (need[no] = need[no] || []).push(e); });
    Object.keys(need).forEach(function (no) {
      var p = productByNo(idx, no);
      var set = function (n) { need[no].forEach(function (e) { e.setAttribute('data-lpr-set', '1'); if (e.textContent !== fmtNum(n)) e.textContent = fmtNum(n); }); };
      if (!p) p = { cafe24No: [no], count: 0 };
      var base = typeof p.count === 'number' ? Promise.resolve(p.count) : loadForData(idx, p).then(function (l) { return visible(l).length; });
      Promise.all([base, loadNativeList()]).then(function (r) {
        var nos = (p.cafe24No || []).map(String);
        set(r[0] + r[1].filter(function (x) { return nos.indexOf(String(x.no)) > -1; }).length);
      });
    });
  }
  function renderBest(host, idx) {
    var p = findProduct(idx, host);
    host.classList.add('lpr');
    if (!p) { host.innerHTML = ''; return Promise.resolve(); }
    return loadFor(idx, p).then(function (raw) {
      var all = visible(raw);
      var list = bestList(all);
      if (list.length < 4) {
        var extra = sortList(all.filter(function (r) { return !r.best && r.photos && r.photos.length && r.rating >= 4; }), 'recommend');
        list = list.concat(extra.slice(0, 12 - list.length));
      }
      host.innerHTML = '';
      if (!list.length) return;
      var title = host.getAttribute('data-title');
      var sec = el('<div class="lpr-sec"><h3 class="lpr-h">' + esc(title || 'BEST REVIEW') + ' <small>' + esc(host.getAttribute('data-subtitle') || '고객님들의 소중한 리뷰') + '</small></h3></div>');
      sec.appendChild(carousel(list, function () { return null; }, false, {}));
      host.appendChild(sec);
    });
  }
  function renderBoard(host, idx) {
    /* 같은 게시판 화면 파일을 쓰는 다른 게시판(문의하기 등)에서는 표시하지 않음 */
    var want = host.getAttribute('data-board') || NATIVE_BOARD || '4';
    var bm = location.search.match(/[?&]board_no=(\d+)/) || location.pathname.match(/\/board\/[^\/]+\/(\d+)\/?/) || location.pathname.match(/\/article\/[^\/]+\/(\d+)\//);
    if (!INLINE && bm && bm[1] !== String(want)) { host.innerHTML = ''; host.style.display = 'none'; return Promise.resolve(); }
    host.classList.add('lpr');
    host.innerHTML = '<div class="lpr-loading">리뷰를 불러오는 중…</div>';
    var products = (idx.products || []).filter(function (p) { return !p.hideOnBoard; });
    return Promise.all(products.map(function (p) { return loadReviews(idx, p.id); }).concat([loadNativeQuick()])).then(function (lists) {
      var nat = lists.pop();
      products.forEach(function (p, i) { lists[i] = lists[i].concat(nativeFor(p, nat)); });
      var byId = {}, pstats = {}, all = [];
      products.forEach(function (p, i) {
        byId[p.id] = p;
        var v = visible(lists[i]);
        pstats[p.id] = stats(v);
        v.forEach(function (r) { r.__pid = p.id; all.push(r); });
      });
      var productOf = function (r) { return byId[r.__pid]; };
      var state = { tab: host.getAttribute('data-tab') === 'list' ? 'list' : 'photo', sort: 'recent', pid: '', page: 1, photo: false };
      host.innerHTML = '';
      var best = bestList(all);
      if (best.length) {
        var sec = el('<div class="lpr-sec"><h3 class="lpr-h" style="justify-content:center">BEST REVIEW</h3></div>');
        sec.appendChild(carousel(best, productOf, true, pstats));
        host.appendChild(sec);
      }
      var wu = writeUrl(null);
      var tabs = el('<div class="lpr-tabs"><button data-tab="photo">포토리뷰 타입</button><button data-tab="list">일반리뷰 타입</button>' + (wu ? '<a class="lpr-write" href="' + esc(wu) + '" style="margin:auto 0 8px auto">리뷰 쓰기</a>' : '') + '</div>');
      host.appendChild(tabs);
      var bar = el('<div class="lpr-boardbar"><div class="lpr-total"></div><div class="lpr-filters">' +
        '<label class="lpr-chk"><input type="checkbox" class="lpr-f-photo">포토리뷰만</label>' +
        (products.length > 1 ? '<select class="lpr-sel lpr-f-prod" aria-label="상품 선택"><option value="">전체 상품</option>' +
          products.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('') + '</select>' : '') +
        '<select class="lpr-sel lpr-f-sort" aria-label="정렬"><option value="recent">최신 리뷰순</option><option value="recommend">추천순</option><option value="high">평점 높은순</option><option value="low">평점 낮은순</option></select>' +
        '</div></div>');
      host.appendChild(bar);
      var body = el('<div></div>');
      host.appendChild(body);
      var pgWrap = el('<div></div>');
      host.appendChild(pgWrap);
      var current = [];
      function draw(scroll) {
        var list = all.filter(function (r) {
          return (!state.pid || r.__pid === state.pid) && (!state.photo || (r.photos && r.photos.length));
        });
        list = sortList(list, state.sort);
        current = list.slice((state.page - 1) * PER_PAGE_BOARD, state.page * PER_PAGE_BOARD);
        bar.querySelector('.lpr-total').innerHTML = '총 <b>' + fmtNum(list.length) + '</b>개의 리뷰';
        [].forEach.call(tabs.querySelectorAll('button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === state.tab); });
        body.innerHTML = '';
        if (!current.length) {
          body.appendChild(el('<div class="lpr-empty">조건에 맞는 리뷰가 없어요</div>'));
        } else if (state.tab === 'photo') {
          var g = el('<div class="lpr-grid"></div>');
          g.innerHTML = current.map(function (r, n) { return cardHTML(r, productOf(r), n, true, pstats); }).join('');
          g.addEventListener('click', function (e) {
            var c = e.target.closest('.lpr-card'); if (!c) return;
            var r = current[+c.getAttribute('data-n')]; openReview(r, productOf(r), 0);
          });
          body.appendChild(g);
        } else {
          var ul = el('<ul class="lpr-list lpr-board-list" style="border-top:1px solid #222"></ul>');
          ul.innerHTML = current.map(function (r, n) { return itemHTML(r, n, productOf(r), true); }).join('');
          bindList(ul, function () { return current; }, productOf);
          body.appendChild(ul);
        }
        pgWrap.innerHTML = '';
        pgWrap.appendChild(pager(list.length, PER_PAGE_BOARD, state.page, function (pg) { state.page = pg; draw(true); }));
        if (scroll) tabs.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      tabs.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-tab]'); if (!b) return; state.tab = b.getAttribute('data-tab'); state.page = 1; draw();
      });
      bar.addEventListener('change', function (e) {
        var t = e.target;
        if (t.classList.contains('lpr-f-photo')) state.photo = t.checked;
        if (t.classList.contains('lpr-f-prod')) state.pid = t.value;
        if (t.classList.contains('lpr-f-sort')) state.sort = t.value;
        state.page = 1; draw();
      });
      draw();
    });
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    INLINE = window.LP_REVIEW_INLINE || INLINE;
    var hosts = document.querySelectorAll('.lp-review,#lp-review');
    var hasCounts = document.querySelector('.snap_review_count[snap_item_id], [data-lp-count]');
    if (!hosts.length && !hasCounts && !document.querySelector('[class*="xans-product"]')) return;
    injectCSS();
    loadIndex().then(function (idx) {
      renderListCounts(idx);
      /* 상품 목록이 늦게 그려지는 화면(메인 슬라이드 등) 대응 */
      if (window.MutationObserver && !window.__lprObs) {
        var tm = null;
        window.__lprObs = new MutationObserver(function () {
          if (tm) return;
          tm = setTimeout(function () { tm = null; if (document.querySelector('.snap_review_count[snap_item_id]:not([data-lpr-done]), [data-lp-count]:not([data-lpr-set]), li.review_cnt:not([data-lpr-done])')) renderListCounts(idx); }, 300);
        });
        window.__lprObs.observe(document.body, { childList: true, subtree: true });
      }
      window.addEventListener('load', function () { renderListCounts(idx); });
      [].forEach.call(hosts, function (h) {
        var type = h.getAttribute('data-type') || 'product';
        var fn = { badge: renderBadge, count: renderCount, product: renderProduct, best: renderBest, board: renderBoard }[type];
        if (!fn) return;
        if (h.style.getPropertyValue('--lpr-c') === '') h.style.setProperty('--lpr-c', h.getAttribute('data-color') || BRAND);
        fn(h, idx).catch(function (err) {
          if (window.console) console.warn('[LP Review]', err);
          if (type === 'product' || type === 'board' || type === 'best') h.innerHTML = '';
        });
      });
    }).catch(function (err) { if (window.console) console.warn('[LP Review]', err); });
  }

  window.LPReview = { __loaded: true, init: init, version: '1.4.7' };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

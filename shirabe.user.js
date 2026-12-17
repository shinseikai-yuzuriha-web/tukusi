// ==UserScript==
// @name         ツクシ フォーマットを調べる（一時用）
// @namespace    shinseikai
// @version      2026.12.17.3
// @description  フォーマット・AI生成・コピー・出力の場所を調べて画面に出す。押して3秒以内にフォーマットのメニューを開く。調べ終わったら消してよい。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  function chain(el) {
    var a = [], t = el;
    for (var i = 0; i < 6 && t && t.tagName; i++) { a.push(t.tagName + (t.id ? '#' + t.id : '') + (t.className ? '.' + ('' + t.className).trim().replace(/\s+/g, '.').slice(0, 24) : '')); t = t.parentElement; }
    return a.join(' < ');
  }
  function leafText(el) { return el.children.length === 0 ? (el.textContent || '').trim() : ''; }
  function addBtn() {
    if (document.getElementById('shirabe-btn') || !document.body) return;
    var b = document.createElement('button');
    b.id = 'shirabe-btn'; b.type = 'button'; b.textContent = 'フォーマットを調べる';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#6a1b9a;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 18px;font:bold 16px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.4);cursor:pointer;';
    b.onclick = start; document.body.appendChild(b);
  }
  function mkbox() {
    var x = document.getElementById('shirabe-box');
    if (!x) { x = document.createElement('div'); x.id = 'shirabe-box'; document.body.appendChild(x); }
    x.style.cssText = 'position:fixed;right:16px;bottom:70px;z-index:2147483001;max-width:600px;max-height:70vh;overflow:auto;background:#fff;border:3px solid #6a1b9a;border-radius:10px;padding:12px;font:11px/1.45 monospace;white-space:pre-wrap;color:#222;box-shadow:0 4px 16px rgba(0,0,0,.4);';
    return x;
  }
  function start() {
    var b = mkbox(), n = 3;
    function show() { b.textContent = '右上の「前田外来再診 ▼」を押してメニューを開いてください。\n' + n + ' 秒後に調べます…'; }
    show();
    var iv = setInterval(function () { n--; if (n > 0) show(); else { clearInterval(iv); grab(b); } }, 1000);
  }
  function grab(b) {
    var out = {};
    // フォーマットの選択肢（メニューを開いた状態）
    try {
      var fmt = [], seen = {}, all = document.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var tx = leafText(all[i]);
        if (!tx || tx.length > 22) continue;
        if (/再診|初診|外来|ベース|SOAP|サマリー/.test(tx)) {
          var k = tx + '|' + all[i].tagName; if (seen[k]) continue; seen[k] = 1;
          fmt.push({ txt: tx, where: chain(all[i]) }); if (fmt.length >= 30) break;
        }
      }
      out.format = fmt;
    } catch (e) { out.e1 = '' + e; }
    // ボタン類：コピー / AI生成 / 新しい記録
    try {
      var acts = [], all2 = document.querySelectorAll('button, a, [role="button"], span, div');
      for (var j = 0; j < all2.length; j++) {
        var t2 = leafText(all2[j]);
        if (/^(コピー|AI生成|新しい記録)$/.test(t2.replace(/[\s　]/g, ''))) acts.push({ txt: t2, where: chain(all2[j]) });
        if (acts.length >= 15) break;
      }
      out.buttons = acts;
    } catch (e) { out.e2 = '' + e; }
    // サマリー参照のスイッチ
    try {
      var sm = [], all4 = document.querySelectorAll('*');
      for (var s = 0; s < all4.length; s++) {
        var ts = leafText(all4[s]);
        if (ts && ts.replace(/[\s　]/g, '').indexOf('サマリー参照') >= 0 && ts.length < 24) {
          var par = all4[s].parentElement;
          var inputs = par ? par.querySelectorAll('input,[role="switch"],[role="checkbox"]') : [];
          sm.push({ txt: ts, where: chain(all4[s]), nearInputs: [].map.call(inputs, function (x) { return x.tagName + (x.type ? '[' + x.type + ']' : '') + (x.id ? '#' + x.id : '') + ' checked=' + x.checked + ' role=' + (x.getAttribute && x.getAttribute('role')); }) });
          break;
        }
      }
      out.summaryRef = sm;
    } catch (e) { out.e4 = '' + e; }
    // 出力（A/P) を含むところ）の場所
    try {
      var o = [], all3 = document.querySelectorAll('div, textarea, pre, p, section');
      for (var m = 0; m < all3.length; m++) {
        var tt = (all3[m].value || all3[m].textContent || '');
        if (tt.indexOf('A/P') >= 0 && tt.indexOf('S)') >= 0 && tt.length < 2000) { o.push({ tag: all3[m].tagName, id: all3[m].id || '', cls: ('' + all3[m].className).slice(0, 30), len: tt.length, where: chain(all3[m]) }); }
        if (o.length >= 6) break;
      }
      out.output = o;
    } catch (e) { out.e3 = '' + e; }
    b.textContent = JSON.stringify(out, null, 1);
  }
  addBtn();
  setInterval(addBtn, 2000);
})();

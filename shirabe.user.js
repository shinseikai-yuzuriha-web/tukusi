// ==UserScript==
// @name         ツクシ フォーマットを調べる（一時用）
// @namespace    shinseikai
// @version      2026.12.17.4
// @description  フォーマットのメニューを自動で開いて、再診・初診の選択肢とサマリー参照スイッチを調べる。調べ終わったら消してよい。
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
  function leaf(el) { return el.children.length === 0 ? (el.textContent || '').trim() : ''; }
  function addBtn() {
    if (document.getElementById('shirabe-btn') || !document.body) return;
    var b = document.createElement('button');
    b.id = 'shirabe-btn'; b.type = 'button'; b.textContent = 'フォーマットを調べる';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#6a1b9a;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 18px;font:bold 16px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.4);cursor:pointer;';
    b.onclick = run; document.body.appendChild(b);
  }
  function mkbox() {
    var x = document.getElementById('shirabe-box');
    if (!x) { x = document.createElement('div'); x.id = 'shirabe-box'; document.body.appendChild(x); }
    x.style.cssText = 'position:fixed;right:16px;bottom:70px;z-index:2147483001;max-width:620px;max-height:72vh;overflow:auto;background:#fff;border:3px solid #6a1b9a;border-radius:10px;padding:12px;font:11px/1.45 monospace;white-space:pre-wrap;color:#222;box-shadow:0 4px 16px rgba(0,0,0,.4);';
    return x;
  }
  function clickFmt() {
    // 現在のフォーマット表示（前田外来…）を押してメニューを開く
    var all = document.querySelectorAll('span, div, button, a');
    for (var i = 0; i < all.length; i++) {
      if (leaf(all[i]).indexOf('前田外来') >= 0) {
        var el = all[i];
        for (var up = 0; up < 3 && el; up++) { try { el.click(); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (e) {} el = el.parentElement; }
        return all[i];
      }
    }
    return null;
  }
  function run() {
    var b = mkbox(); b.textContent = 'メニューを開いています…';
    var trig = clickFmt();
    setTimeout(function () { grab(b, trig); }, 600);
  }
  function grab(b, trig) {
    var out = {};
    out.trigger = trig ? { txt: leaf(trig), where: chain(trig) } : 'なし';
    // 開いたメニューの選択肢（再診・初診）
    try {
      var fmt = [], seen = {}, all = document.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var tx = leaf(all[i]);
        if (!tx || tx.length > 30) continue;
        if (/再診|初診/.test(tx)) { var k = tx + '|' + chain(all[i]); if (seen[k]) continue; seen[k] = 1; fmt.push({ txt: tx, where: chain(all[i]) }); if (fmt.length >= 20) break; }
      }
      out.formatOptions = fmt;
    } catch (e) { out.e1 = '' + e; }
    // サマリー参照（文字と、近くのスイッチ・親）
    try {
      var sm = [], all2 = document.querySelectorAll('*');
      for (var j = 0; j < all2.length; j++) {
        var el = all2[j], tt = (el.textContent || '');
        if (tt.indexOf('サマリー参照') >= 0 && tt.replace(/\s/g, '').length < 20 && el.children.length <= 3) {
          sm.push({ tag: el.tagName, txt: tt.trim(), where: chain(el), html: (el.outerHTML || '').replace(/\s+/g, ' ').slice(0, 220) });
          if (sm.length >= 4) break;
        }
      }
      out.summaryRef = sm;
    } catch (e) { out.e2 = '' + e; }
    // ボタン
    try {
      var acts = [], all3 = document.querySelectorAll('button, a, [role="button"], span, div');
      for (var m = 0; m < all3.length; m++) { var t3 = leaf(all3[m]).replace(/[\s　]/g, ''); if (/^(AI生成|新しい記録)$/.test(t3)) acts.push({ txt: leaf(all3[m]), where: chain(all3[m]) }); if (acts.length >= 8) break; }
      out.buttons = acts;
    } catch (e) {}
    b.textContent = JSON.stringify(out, null, 1);
  }
  addBtn();
  setInterval(addBtn, 2000);
})();

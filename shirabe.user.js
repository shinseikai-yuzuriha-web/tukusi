// ==UserScript==
// @name         ツクシ フォーマットを調べる（一時用）
// @namespace    shinseikai
// @version      2026.12.17.2
// @description  フォーマット選択の作りを調べて画面に出す。押して3秒以内にメニューを開くと、開いた状態を調べる。調べ終わったら消してよい。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  function chain(el) {
    var a = [], t = el;
    for (var i = 0; i < 5 && t && t.tagName; i++) { a.push(t.tagName + (t.id ? '#' + t.id : '') + (t.className ? '.' + ('' + t.className).trim().replace(/\s+/g, '.').slice(0, 30) : '')); t = t.parentElement; }
    return a.join(' < ');
  }
  function addBtn() {
    if (document.getElementById('shirabe-btn') || !document.body) return;
    var b = document.createElement('button');
    b.id = 'shirabe-btn';
    b.type = 'button';
    b.textContent = 'フォーマットを調べる';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#6a1b9a;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 18px;font:bold 16px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.4);cursor:pointer;';
    b.onclick = start;
    document.body.appendChild(b);
  }
  function box() {
    var x = document.getElementById('shirabe-box');
    if (!x) { x = document.createElement('div'); x.id = 'shirabe-box'; document.body.appendChild(x); }
    x.style.cssText = 'position:fixed;right:16px;bottom:70px;z-index:2147483001;max-width:560px;max-height:66vh;overflow:auto;background:#fff;border:3px solid #6a1b9a;border-radius:10px;padding:12px;font:12px/1.5 monospace;white-space:pre-wrap;color:#222;box-shadow:0 4px 16px rgba(0,0,0,.4);';
    return x;
  }
  function start() {
    var b = box();
    var n = 3;
    b.textContent = 'メニューを開いてください（右上の「前田外来再診 ▼」を押す）。\n' + n + ' 秒後に調べます…';
    var iv = setInterval(function () {
      n--;
      if (n > 0) { b.textContent = 'メニューを開いてください（右上の「前田外来再診 ▼」を押す）。\n' + n + ' 秒後に調べます…'; }
      else { clearInterval(iv); grab(b); }
    }, 1000);
  }
  function grab(b) {
    var out = {};
    try {
      var hits = [], all = document.querySelectorAll('*'), seen = {};
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.children.length !== 0) continue;
        var tx = (el.textContent || '').trim();
        if (!tx || tx.length > 24) continue;
        if (/再診|初診|外来|フォーマット|サマリー|SOAP|ベース|カルテ/.test(tx)) {
          var key = tx + '|' + el.tagName;
          if (seen[key]) continue; seen[key] = 1;
          hits.push({ txt: tx, where: chain(el) });
          if (hits.length >= 40) break;
        }
      }
      out.items = hits;
    } catch (e) { out.err = '' + e; }
    try {
      var roles = [];
      document.querySelectorAll('[role="option"],[role="listbox"],[role="menu"],[role="menuitem"],li').forEach(function (el) {
        var tx = (el.textContent || '').trim();
        if (tx && tx.length < 24 && /再診|初診|外来|カルテ/.test(tx)) roles.push({ txt: tx, where: chain(el) });
      });

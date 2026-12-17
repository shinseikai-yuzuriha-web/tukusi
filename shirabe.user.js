// ==UserScript==
// @name         ツクシ フォーマットを調べる（一時用）
// @namespace    shinseikai
// @version      2026.12.17.1
// @description  フォーマット選択の作りを調べて画面に出す。調べ終わったら消してよい。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  function addBtn() {
    if (document.getElementById('shirabe-btn') || !document.body) return;
    var b = document.createElement('button');
    b.id = 'shirabe-btn';
    b.type = 'button';
    b.textContent = 'フォーマットを調べる';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#6a1b9a;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 18px;font:bold 16px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.4);cursor:pointer;';
    b.onclick = run;
    document.body.appendChild(b);
  }
  function run() {
    var out = {};
    try {
      out.selects = [].map.call(document.querySelectorAll('select'), function (s) {
        return { id: s.id || '', name: s.name || '', value: s.value, opts: [].map.call(s.options, function (o) { return o.text; }) };
      });
    } catch (e) { out.selErr = '' + e; }
    try {
      var hits = [];
      var all = document.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.children.length === 0 && /前田外来/.test(el.textContent || '')) {
          hits.push({ tag: el.tagName, id: el.id || '', cls: (el.className || '').toString().slice(0, 40), txt: (el.textContent || '').trim().slice(0, 30) });
          if (hits.length >= 8) break;
        }
      }
      out.fmt = hits;
    } catch (e) { out.fmtErr = '' + e; }
    try {
      var others = [];
      ['フォーマット選択', '共有フォーマット', 'フォーマット'].forEach(function (w) {
        var all = document.querySelectorAll('*');
        for (var i = 0; i < all.length; i++) {
          var el = all[i];
          if (el.children.length === 0 && (el.textContent || '').indexOf(w) >= 0) { others.push({ word: w, tag: el.tagName, id: el.id || '', cls: (el.className || '').toString().slice(0, 40) }); break; }
        }
      });
      out.labels = others;
    } catch (e) {}

    var box = document.getElementById('shirabe-box') || document.createElement('div');
    box.id = 'shirabe-box';
    box.style.cssText = 'position:fixed;right:16px;bottom:70px;z-index:2147483001;max-width:520px;max-height:60vh;overflow:auto;background:#fff;border:3px solid #6a1b9a;border-radius:10px;padding:12px;font:12px/1.5 monospace;white-space:pre-wrap;color:#222;box-shadow:0 4px 16px rgba(0,0,0,.4);';
    box.textContent = JSON.stringify(out, null, 1);
    document.body.appendChild(box);
  }
  addBtn();
  setInterval(addBtn, 2000);
})();

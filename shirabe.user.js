// ==UserScript==
// @name         ツクシ フォーマットを調べる（一時用）
// @namespace    shinseikai
// @version      2026.12.17.5
// @description  録音する側（audio-upload）と同じパネルのフォーマットを特定する。調べ終わったら消してよい。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  function chain(el) { var a = [], t = el; for (var i = 0; i < 7 && t && t.tagName; i++) { a.push(t.tagName + (t.id ? '#' + t.id : '') + (t.className ? '.' + ('' + t.className).trim().replace(/\s+/g, '.').slice(0, 26) : '')); t = t.parentElement; } return a.join(' < '); }
  function panel(el) { var t = el; for (var i = 0; i < 10 && t; i++) { if (/flex-none/.test('' + (t.className || ''))) return t; t = t.parentElement; } return null; }
  function addBtn() {
    if (document.getElementById('shirabe-btn') || !document.body) return;
    var b = document.createElement('button'); b.id = 'shirabe-btn'; b.type = 'button'; b.textContent = 'フォーマットを調べる';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#6a1b9a;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 18px;font:bold 16px sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.4);cursor:pointer;';
    b.onclick = run; document.body.appendChild(b);
  }
  function run() {
    var out = {};
    var au = document.getElementById('audio-upload');
    var auPanel = au ? panel(au) : null;
    out.audioUpload = au ? { found: true, panelChain: auPanel ? chain(auPanel) : '(flex-noneの親なし)' } : { found: false };
    // AI生成ボタンのパネル
    var ai = document.querySelectorAll('button[title="AI生成"]');
    out.aigen = [].map.call(ai, function (b) { var pp = panel(b); return { samePanelAsAudio: !!(pp && auPanel && pp === auPanel), where: chain(b) }; });
    // autoSaver のパネル
    var sav = document.querySelectorAll('input[name="autoSaver"]');
    out.autoSaver = [].map.call(sav, function (s) { var pp = panel(s); return { checked: s.checked, samePanelAsAudio: !!(pp && auPanel && pp === auPanel) }; });
    // フォーマットらしい選ぶ所（text-cyan-600 block relative）。サマリーは除く。
    var fmts = [], ds = document.querySelectorAll('div');
    for (var i = 0; i < ds.length; i++) {
      var c = '' + (ds[i].className || '');
      if (/text-cyan-600/.test(c) && /(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) {
        var tx = ('' + ds[i].textContent).trim().slice(0, 24);
        if (/ベース|サマリー|タグ/.test(tx)) continue;
        var pp = panel(ds[i]);
        fmts.push({ text: tx, samePanelAsAudio: !!(pp && auPanel && pp === auPanel), hasPanel: !!pp });
      }
    }
    out.formats = fmts;
    var box = document.getElementById('shirabe-box') || document.createElement('div');
    box.id = 'shirabe-box';
    box.style.cssText = 'position:fixed;right:16px;bottom:70px;z-index:2147483001;max-width:620px;max-height:72vh;overflow:auto;background:#fff;border:3px solid #6a1b9a;border-radius:10px;padding:12px;font:12px/1.5 monospace;white-space:pre-wrap;color:#222;box-shadow:0 4px 16px rgba(0,0,0,.4);';
    box.textContent = JSON.stringify(out, null, 1);
    document.body.appendChild(box);
  }
  addBtn(); setInterval(addBtn, 2000);
})();

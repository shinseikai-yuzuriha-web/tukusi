// ==UserScript==
// @name         ツクシ 録音して送る（前田）
// @namespace    shinseikai
// @version      2026.12.17.6
// @description  ツクシの画面で録音し、ツクシ自身の「音声アップロード」へそのまま渡す。PCにファイルを保存しない（消す手間なし）。送ったあと「AI生成」は手で押す。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// @downloadURL  https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// ==/UserScript==
// 患者の声はこのPCとツクシの中だけで扱います。録音はPCに保存しません。
(function () {
  'use strict';

  // ---- 録音（メモリの中だけ。PCに保存しない） ----
  var rec = null, chunks = [], stream = null, startTs = 0, timer = 0, state = 'idle';
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function elapsed() { var s = Math.floor((Date.now() - startTs) / 1000); return Math.floor(s / 60) + ':' + two(s % 60); }

  // ツクシの「新しい記録」ボタンを探して押す（押すたびに別の記録にして、録音がたまらないようにする）
  function clickNewRecord() {
    try {
      var els = document.querySelectorAll('button, a, span, div');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.children.length === 0 && (el.textContent || '').replace(/[\s　]/g, '') === '新しい記録') {
          // 一番内側の文字要素を直接クリック（クリックは上に伝わるので、親のボタンにも届く）
          try { el.click(); } catch (e) {}
          try { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); } catch (e) {}
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  async function start() {
    if (box) box.style.display = 'none';
    // 録音の前に「新しい記録」を押して、まっさらな記録にする（ボタンがあるとき＝すでに録音がある記録のとき）
    var madeNew = clickNewRecord();
    if (madeNew) await new Promise(function (r) { setTimeout(r, 900); });
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) { msg('マイクが使えませんでした。マイクのテストページで確かめてください。', true); return; }
    chunks = [];
    var opt = {};
    try { if (window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) opt = { mimeType: 'audio/webm;codecs=opus' }; } catch (e) {}
    try { rec = new MediaRecorder(stream, opt); } catch (e) { try { rec = new MediaRecorder(stream); } catch (e2) { msg('このブラウザでは録音できませんでした。', true); return; } }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = onStop;
    rec.start();
    startTs = Date.now();
    setState('rec');
    timer = setInterval(function () { if (btn) btn.textContent = '■ 停止して送る（録音中 ' + elapsed() + '）'; }, 500);
  }
  function stop() {
    clearInterval(timer);
    try { rec && rec.state !== 'inactive' && rec.stop(); } catch (e) {}
    try { stream && stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  }
  function onStop() {
    var blob = new Blob(chunks, { type: 'audio/webm' });
    chunks = [];
    if (blob.size < 2000) { setState('idle'); msg('録音がとても短いか、音が入っていませんでした。もう一度録ってください。', true); return; }
    setState('send');
    try {
      deliver(blob);
      setState('done');
      msg('✅ ツクシに渡しました。\nこのあと「AI生成」を押してください。', false);
    } catch (e) {
      setState('idle');
      if (e && e.message === 'no-input') msg('⚠ 音声アップロードの場所が見つかりませんでした。手の「音声アップロード」で送ってください。', true);
      else msg('⚠ 渡せませんでした。手の「音声アップロード」で送ってください。', true);
    }
  }

  // ツクシ自身の音声アップロード欄に、録音を渡す（セッション作り・送信はツクシに任せる）
  function findInput() {
    var el = document.getElementById('audio-upload');
    if (el && el.type === 'file') return el;
    var list = document.querySelectorAll('input[type=file]');
    for (var i = 0; i < list.length; i++) {
      var a = (list[i].accept || '').toLowerCase();
      if (a.indexOf('webm') >= 0 || a.indexOf('.mp3') >= 0 || a.indexOf('audio') >= 0) return list[i];
    }
    return null;
  }
  function deliver(blob) {
    var inp = findInput();
    if (!inp) throw new Error('no-input');
    var d = new Date();
    var name = '録音_' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '_' + two(d.getHours()) + two(d.getMinutes()) + '.webm';
    var file = new File([blob], name, { type: 'audio/webm' });
    var dt = new DataTransfer();
    dt.items.add(file);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ---- 画面 ----
  var btn = null, box = null;
  function setState(s) {
    state = s;
    if (!btn) return;
    if (s === 'idle') { btn.textContent = '● 録音して送る'; btn.style.background = '#1a7f4b'; btn.disabled = false; }
    else if (s === 'rec') { btn.style.background = '#c62828'; btn.disabled = false; }
    else if (s === 'send') { btn.textContent = '送っています…'; btn.style.background = '#8a8a8a'; btn.disabled = true; }
    else if (s === 'done') { btn.textContent = '✅ 送れました'; btn.style.background = '#1a7f4b'; btn.disabled = false; setTimeout(function () { if (state === 'done') setState('idle'); }, 12000); }
  }
  function msg(text, isErr) {
    if (!box) return;
    box.style.display = 'block';
    box.style.background = isErr ? '#c62828' : '#1a7f4b';
    box.textContent = text;
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.style.display = 'none'; }, isErr ? 20000 : 14000);
  }
  function addUI() {
    if (document.getElementById('tukusi-rec-wrap') || !document.body) return;
    btn = document.createElement('button');
    btn.id = 'tukusi-rec-btn';
    btn.type = 'button';
    btn.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147482000;border:3px solid #fff;border-radius:12px;padding:14px 22px;font:bold 18px sans-serif;color:#fff;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.4);';
    btn.onclick = function () { if (state === 'idle' || state === 'done') start(); else if (state === 'rec') stop(); };
    box = document.createElement('div');
    box.id = 'tukusi-rec-wrap';
    box.style.cssText = 'display:none;position:fixed;left:16px;bottom:78px;z-index:2147482001;max-width:380px;color:#fff;border:3px solid #fff;border-radius:11px;padding:14px 18px;font:bold 17px/1.5 sans-serif;white-space:pre-line;box-shadow:0 4px 16px rgba(0,0,0,.45);';
    document.body.appendChild(btn); document.body.appendChild(box);
    setState('idle');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUI);
  else addUI();
  setInterval(addUI, 2000);
})();

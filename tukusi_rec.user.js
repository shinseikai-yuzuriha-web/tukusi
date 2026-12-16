// ==UserScript==
// @name         ツクシ 録音して送る（前田）
// @namespace    shinseikai
// @version      2026.12.17.2
// @description  ツクシの画面で録音し、そのまま音声アップロードへ送る。PCにファイルを保存しない（消す手間なし）。送ったあと「AI生成」は手で押す。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-start
// @updateURL    https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// @downloadURL  https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// ==/UserScript==
// 患者の声はこのPCとツクシの中だけで扱います。録音はPCに保存しません。
(function () {
  'use strict';
  var API = {};                 // sub / storage / session
  var AUTH = null;              // ツクシの画面が使っているログインの鍵を借りる
  var RE = /\/subscriptions\/([^/?]+)\/storages\/([^/?]+)\/sessions\/([^/?]+)/;
  var origFetch = window.fetch;

  function grabHeader(h, name) {
    if (!h) return null;
    try {
      if (typeof Headers !== 'undefined' && h instanceof Headers) return h.get(name);
      if (Array.isArray(h)) { for (var i = 0; i < h.length; i++) { if ((h[i][0] + '').toLowerCase() === name) return h[i][1]; } return null; }
      for (var k in h) { if (k.toLowerCase() === name) return h[k]; }
    } catch (e) {}
    return null;
  }
  function note(url, headers) {
    try {
      var m = (url || '').match(RE);
      if (m) { API.sub = m[1]; API.storage = m[2]; API.session = m[3]; }
      var a = grabHeader(headers, 'authorization');
      if (a) AUTH = a;
    } catch (e) {}
  }
  // 画面が出す通信から、鍵と送り先（患者の記録）を読み取る
  window.fetch = function (input, init) {
    try {
      var url = (typeof input === 'string') ? input : (input && input.url) || '';
      note(url, (init && init.headers) || (input && input.headers));
    } catch (e) {}
    return origFetch.apply(this, arguments);
  };
  try {
    var oOpen = XMLHttpRequest.prototype.open, oSet = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.open = function (m, url) { try { note(url, null); } catch (e) {} return oOpen.apply(this, arguments); };
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) { try { if (k && k.toLowerCase() === 'authorization') AUTH = v; } catch (e) {} return oSet.apply(this, arguments); };
  } catch (e) {}
  function scan(qs) {
    try {
      new URLSearchParams(qs).forEach(function (v, k) {
        var kl = k.toLowerCase();
        if (!API.sub && kl.indexOf('subscription') >= 0) API.sub = v;
        else if (!API.storage && kl.indexOf('storage') >= 0) API.storage = v;
        else if (!API.session && kl.indexOf('session') >= 0) API.session = v;
      });
    } catch (e) {}
  }
  function fromUrl() {
    scan(location.search);
    if (location.hash && location.hash.indexOf('=') >= 0) scan(location.hash.replace(/^#/, ''));
  }

  // ---- 録音 ----
  var rec = null, chunks = [], stream = null, startTs = 0, timer = 0, state = 'idle';
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function elapsed() { var s = Math.floor((Date.now() - startTs) / 1000); return Math.floor(s / 60) + ':' + two(s % 60); }

  async function start() {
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
  async function onStop() {
    var blob = new Blob(chunks, { type: 'audio/webm' });
    chunks = [];
    if (blob.size < 2000) { setState('idle'); msg('録音がとても短いか、音が入っていませんでした。もう一度録ってください。', true); return; }
    setState('send');
    try {
      await upload(blob);
      setState('idle');
      msg('送れました。ツクシの「AI生成」を押してください。（録音はPCに保存していません）', false);
    } catch (e) {
      setState('idle');
      var m = (e && e.message) || '';
      if (m === 'no-session') msg('送り先が足りません（患者 ' + (API.sub ? '✓' : '×') + ' ／ 保存先 ' + (API.storage ? '✓' : '×') + ' ／ 記録 ' + (API.session ? '✓' : '×') + '）。ツクシで「新しい記録」を開いてから、もう一度押してください。', true);
      else if (m === 'no-auth') msg('ツクシのログインが読み取れません。ツクシの画面を一度操作してから、もう一度押してください。', true);
      else if (m.indexOf('http-') === 0) msg('送れませんでした（エラー ' + m.slice(5) + '）。もう一度試すか、手の「音声アップロード」で送ってください。', true);
      else msg('送れませんでした。手の「音声アップロード」で送ってください。', true);
    }
  }
  async function upload(blob) {
    fromUrl();
    if (!API.sub || !API.storage || !API.session) throw new Error('no-session');
    if (!AUTH) throw new Error('no-auth');
    var fd = new FormData();
    var d = new Date(), name = '録音_' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '_' + two(d.getHours()) + two(d.getMinutes()) + '.webm';
    fd.append('audio', blob, name);
    var url = 'https://api.tukusi.net/subscriptions/' + API.sub + '/storages/' + API.storage + '/sessions/' + API.session + '/inputs/audio-upload';
    var r = await origFetch.call(window, url, { method: 'POST', headers: { authorization: AUTH }, body: fd, mode: 'cors', credentials: 'include' });
    if (!r.ok) throw new Error('http-' + r.status);
    return r;
  }

  // ---- 画面 ----
  var btn = null, box = null;
  function setState(s) {
    state = s;
    if (!btn) return;
    if (s === 'idle') { btn.textContent = '● 録音して送る'; btn.style.background = '#1a7f4b'; btn.disabled = false; }
    else if (s === 'rec') { btn.style.background = '#c62828'; btn.disabled = false; }
    else if (s === 'send') { btn.textContent = '送っています…'; btn.style.background = '#8a8a8a'; btn.disabled = true; }
  }
  function msg(text, isErr) {
    if (!box) return;
    box.style.display = 'block';
    box.style.borderColor = isErr ? '#c62828' : '#1a7f4b';
    box.style.color = isErr ? '#8a1a1a' : '#14532d';
    box.textContent = text;
    clearTimeout(box._t);
    if (!isErr) box._t = setTimeout(function () { box.style.display = 'none'; }, 8000);
  }
  function addUI() {
    if (document.getElementById('tukusi-rec-wrap') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'tukusi-rec-wrap';
    wrap.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147482000;font-family:sans-serif;';
    btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'display:block;border:3px solid #fff;border-radius:12px;padding:14px 22px;font:bold 18px sans-serif;color:#fff;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.4);';
    btn.onclick = function () { if (state === 'idle') start(); else if (state === 'rec') stop(); };
    box = document.createElement('div');
    box.style.cssText = 'display:none;max-width:340px;margin-top:8px;background:#fff;border:2px solid #1a7f4b;border-radius:9px;padding:9px 12px;font:14px/1.5 sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25);';
    wrap.appendChild(btn); wrap.appendChild(box);
    document.body.appendChild(wrap);
    setState('idle');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUI);
  else addUI();
  setInterval(addUI, 2000);
})();

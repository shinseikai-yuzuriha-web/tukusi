// ==UserScript==
// @name         ツクシ 録音して送る（前田）
// @namespace    shinseikai
// @version      2026.12.17.10
// @description  再診/初診のワンクリックで、新しい記録・フォーマット選択・サマリー参照OFF・録音・アップロード・AI生成まで自動。コピーも1クリック。
// @match        https://tukusi.net/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// @downloadURL  https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_rec.user.js
// ==/UserScript==
// 患者の声はこのPCとツクシの中だけで扱います。録音はPCに保存しません。
(function () {
  'use strict';
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clickDeep(el) { if (el) { try { el.click(); } catch (e) {} } }  // 1回だけ押す（React はバブリングで拾う）
  function leaf(el) { return el.children.length === 0 ? (el.textContent || '') : ''; }

  // ---- ツクシ側の操作 ----
  function clickNewRecord() {
    var els = document.querySelectorAll('button, a, span, div');
    for (var i = 0; i < els.length; i++) {
      if (leaf(els[i]).replace(/[\s　]/g, '') === '新しい記録') { clickDeep(els[i]); return true; }
    }
    return false;
  }
  // フォーマットの選ぶ所（今の値が SOAP でも前田外来でも関係なく、場所で見つける）
  function findTrigger() {
    // 新しい記録のパネル（AI生成がある側）に絞って、text-cyan-600 の選択表示を探す
    var ai = document.querySelector('button[title="AI生成"]');
    var panel = ai && ai.closest ? ai.closest('[class*="flex-none"]') : null;
    var scope = panel || document;
    var ds = scope.querySelectorAll('div');
    for (var i = 0; i < ds.length; i++) {
      var c = '' + (ds[i].className || '');
      if (/text-cyan-600/.test(c) && /(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) return ds[i];
    }
    // 予備：前田外来の文字から探す
    var els = document.querySelectorAll('span, div, button, a');
    for (var j = 0; j < els.length; j++) { if (leaf(els[j]).indexOf('前田外来') >= 0) return els[j]; }
    return null;
  }
  function panelOf(el) { var t = el; for (var i = 0; i < 8 && t; i++) { if (/flex-none/.test('' + (t.className || ''))) return t; t = t.parentElement; } return document; }
  async function selectFormat(kind) { // kind: '再診' or '初診'
    var want = ('前田外来' + kind).replace(/[\s　]/g, '');
    // AI生成と同じパネル（＝録音する側）のフォーマットだけを狙う
    var ai = document.querySelector('button[title="AI生成"]');
    var aiPanel = ai ? panelOf(ai) : null;
    var all = document.querySelectorAll('div'), cands = [], cands2 = [];
    for (var i = 0; i < all.length; i++) {
      var c = '' + (all[i].className || '');
      if (/text-cyan-600/.test(c) && /(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) {
        var curtx = ('' + all[i].textContent).replace(/[\s　]/g, '');
        if (/ベース|サマリー|タグ/.test(curtx)) continue; // サマリー選択は飛ばす
        if (aiPanel && panelOf(all[i]) === aiPanel) cands.push(all[i]);  // 録音する側
        else cands2.push(all[i]);                                        // 予備
      }
    }
    if (!cands.length) cands = cands2;   // 同じパネルが無ければ予備を使う
    for (var t = 0; t < cands.length && t < 8; t++) {
      clickDeep(cands[t]);           // メニューを開く
      await sleep(320);
      var li = document.querySelectorAll('li, [role="option"]');
      var hasFmt = false, target = null;
      for (var j = 0; j < li.length; j++) {
        var tx = ('' + li[j].textContent).replace(/[\s　]/g, '');
        if (tx.indexOf('前田外来') >= 0) { hasFmt = true; if (tx.indexOf(want) >= 0) target = li[j]; }
      }
      if (target) { clickDeep(target); return true; }   // フォーマットのメニューで、目的の項目を押した
      if (hasFmt) {                                      // フォーマットのメニューだが項目名が少し違う → 一番小さい一致を押す
        var best = null, bl = 1e9;
        for (var k = 0; k < li.length; k++) { var t2 = ('' + li[k].textContent).replace(/[\s　]/g, ''); if (t2.indexOf(want) >= 0 && t2.length < bl) { bl = t2.length; best = li[k]; } }
        if (best) { clickDeep(best); return true; }
      }
      clickDeep(cands[t]);           // このメニューは違ったので閉じて次へ
      await sleep(120);
    }
    return false;
  }
  function summaryOff() {
    var ins = document.querySelectorAll('input[name="autoSaver"]');
    for (var i = 0; i < ins.length; i++) {
      if (ins[i].checked) {
        // input は <label> の中にあり、input を押すと二重に切り替わって戻るので、label（なければスライダー）を押す
        var lab = (ins[i].closest && ins[i].closest('label')) || ins[i].parentElement || ins[i];
        try { lab.click(); } catch (e) {}
      }
    }
  }
  function clickAIgen() {
    var b = document.querySelector('button[title="AI生成"]');
    if (b) { clickDeep(b); return true; }
    var all = document.querySelectorAll('button');
    for (var i = 0; i < all.length; i++) { if (('' + all[i].textContent).replace(/[\s　]/g, '') === 'AI生成') { clickDeep(all[i]); return true; } }
    return false;
  }

  // ---- 録音（メモリの中だけ。PCに保存しない） ----
  var rec = null, chunks = [], stream = null, startTs = 0, timer = 0, state = 'idle', activeKind = '';
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function elapsed() { var s = Math.floor((Date.now() - startTs) / 1000); return Math.floor(s / 60) + ':' + two(s % 60); }

  async function start(kind) {
    if (state !== 'idle') return;
    activeKind = kind;
    setState('setup');
    msg('準備中…（新しい記録・フォーマット・サマリー参照）', false);
    try {
      clickNewRecord();
      await sleep(900);
      await selectFormat(kind);
      await sleep(300);
      var trig = findTrigger();
      summaryOff();
      await sleep(150);
    } catch (e) {}
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { setState('idle'); msg('マイクが使えませんでした。マイクのテストページで確かめてください。', true); return; }
    chunks = [];
    var opt = {};
    try { if (window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) opt = { mimeType: 'audio/webm;codecs=opus' }; } catch (e) {}
    try { rec = new MediaRecorder(stream, opt); } catch (e) { try { rec = new MediaRecorder(stream); } catch (e2) { setState('idle'); msg('このブラウザでは録音できませんでした。', true); return; } }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = onStop;
    rec.start();
    startTs = Date.now();
    setState('rec');
    box && (box.style.display = 'none');
    timer = setInterval(updateRecLabel, 500);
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
    var name;
    try { name = deliver(blob); }
    catch (e) { setState('idle'); msg('音声を渡せませんでした。手の「音声アップロード」で送ってください。', true); return; }
    // アップロードが済んで記録に出たら、AI生成を押す
    msg('送っています…（アップロードが終わるとAI生成します）', false);
    var ok = await waitUploaded(name, 30000);
    var trig = findTrigger();
    clickAIgen();
    setState('idle');
    if (ok) msg('AI生成を始めました。出力が出たら「📋 コピー」を押してください。', false);
    else msg('AI生成を押しました（アップロードの確認はできませんでした）。出力を確かめてください。', false);
  }
  function waitUploaded(name, ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      var iv = setInterval(function () {
        var hit = false;
        try {
          var all = document.querySelectorAll('*');
          for (var i = 0; i < all.length; i++) { if (all[i].children.length === 0 && ('' + all[i].textContent).indexOf(name.replace('.webm', '')) >= 0) { hit = true; break; } }
        } catch (e) {}
        if (hit) { clearInterval(iv); resolve(true); }
        else if (Date.now() - t0 > ms) { clearInterval(iv); resolve(false); }
      }, 600);
    });
  }
  function deliver(blob) {
    var inp = document.getElementById('audio-upload') || (function () {
      var l = document.querySelectorAll('input[type=file]');
      for (var i = 0; i < l.length; i++) { var a = (l[i].accept || '').toLowerCase(); if (a.indexOf('webm') >= 0 || a.indexOf('.mp3') >= 0) return l[i]; }
      return null;
    })();
    if (!inp) throw new Error('no-input');
    var d = new Date();
    var name = '録音_' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '_' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + '.webm';
    var file = new File([blob], name, { type: 'audio/webm' });
    var dt = new DataTransfer();
    dt.items.add(file);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return name;
  }

  // ---- コピー（出力の文をクリップボードへ。ドラッグなし） ----
  function grabNote() {
    var best = null, bl = 1e9;
    var all = document.querySelectorAll('div, section, article, pre, p');
    for (var i = 0; i < all.length; i++) {
      var tx = all[i].innerText || '';
      if (/A\/P/.test(tx) && /血圧|体温|バイタル/.test(tx) && (/【説明|現在の処方|継続|処方/.test(tx)) && tx.length < 3000) {
        if (tx.length < bl) { bl = tx.length; best = tx; }
      }
    }
    return best ? best.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : null;
  }
  async function copyNote() {
    var note = grabNote();
    if (!note) { msg('出力が見つかりませんでした。AI生成が終わってから押してください。', true); return; }
    var done = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(note); done = true; } } catch (e) {}
    if (!done) {
      try {
        var ta = document.createElement('textarea'); ta.value = note; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done = true;
      } catch (e) {}
    }
    if (done) msg('コピーしました。モバカルで「外来カルテに入れる」を押してください。', false);
    else msg('コピーできませんでした。出力をドラッグしてコピーしてください。', true);
  }

  // ---- 画面 ----
  var reBtn = null, shoBtn = null, copyBtn = null, box = null;
  function updateRecLabel() {
    var b = (activeKind === '初診') ? shoBtn : reBtn;
    if (b) b.textContent = '■ 停止して送る（録音中 ' + elapsed() + '）';
  }
  function setState(s) {
    state = s;
    var busy = (s !== 'idle');
    if (reBtn) {
      if (s === 'rec' && activeKind === '再診') { reBtn.textContent = '■ 停止して送る（録音中 0:00）'; reBtn.style.background = '#c62828'; reBtn.disabled = false; }
      else { reBtn.textContent = '● 録音して送る（再診）'; reBtn.style.background = '#1a7f4b'; reBtn.disabled = busy && !(s === 'rec' && activeKind === '再診'); }
    }
    if (shoBtn) {
      if (s === 'rec' && activeKind === '初診') { shoBtn.textContent = '■ 停止して送る（録音中 0:00）'; shoBtn.style.background = '#c62828'; shoBtn.disabled = false; }
      else { shoBtn.textContent = '● 録音して送る（初診）'; shoBtn.style.background = '#1565c0'; shoBtn.disabled = busy && !(s === 'rec' && activeKind === '初診'); }
    }
    if (copyBtn) copyBtn.disabled = (s === 'rec' || s === 'setup' || s === 'send');
  }
  function msg(text, isErr) {
    if (!box) return;
    box.style.display = 'block';
    box.style.background = isErr ? '#c62828' : '#1a7f4b';
    box.textContent = text;
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.style.display = 'none'; }, isErr ? 20000 : 13000);
  }
  function mkBtn(txt, bg) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = txt;
    b.style.cssText = 'display:block;width:100%;margin-top:6px;border:3px solid #fff;border-radius:11px;padding:12px 18px;font:bold 17px sans-serif;color:#fff;cursor:pointer;background:' + bg + ';box-shadow:0 3px 10px rgba(0,0,0,.35);';
    return b;
  }
  function addUI() {
    if (document.getElementById('tukusi-rec-wrap') || !document.body) return;
    var wrap = document.createElement('div');
    wrap.id = 'tukusi-rec-wrap';
    wrap.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:2147482000;width:260px;font-family:sans-serif;';
    box = document.createElement('div');
    box.style.cssText = 'display:none;margin-bottom:8px;color:#fff;border:3px solid #fff;border-radius:10px;padding:12px 14px;font:bold 15px/1.5 sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.45);';
    reBtn = mkBtn('● 録音して送る（再診）', '#1a7f4b');
    reBtn.onclick = function () { if (state === 'idle') start('再診'); else if (state === 'rec' && activeKind === '再診') stop(); };
    shoBtn = mkBtn('● 録音して送る（初診）', '#1565c0');
    shoBtn.onclick = function () { if (state === 'idle') start('初診'); else if (state === 'rec' && activeKind === '初診') stop(); };
    copyBtn = mkBtn('📋 コピー', '#6a1b9a');
    copyBtn.onclick = function () { copyNote(); };
    wrap.appendChild(box); wrap.appendChild(reBtn); wrap.appendChild(shoBtn); wrap.appendChild(copyBtn);
    document.body.appendChild(wrap);
    setState('idle');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUI);
  else addUI();
  setInterval(addUI, 2000);
})();

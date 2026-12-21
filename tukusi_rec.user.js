// ==UserScript==
// @name         ツクシ 録音して送る（前田）
// @namespace    shinseikai
// @version      2026.12.22.2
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
  // ---- 「順番」で新しい記録を狙う（枠の形に頼らない）----
  // 新しい記録は右端＝DOMの最後にできる。一番最後の AI生成 を基準に、
  // そのすぐ前にあるフォーマット欄・サマリー参照を使えば、必ず同じ（新しい）記録になる。
  function aFollowsB(a, b) { // a が b より後ろ（文書順）なら true
    try { return !!(b.compareDocumentPosition(a) & 4); } catch (e) { return false; }
  }
  function lastAIgen() {
    var bs = document.querySelectorAll('button[title="AI生成"]');
    if (bs.length) return bs[bs.length - 1];
    var all = document.querySelectorAll('button'), last = null;
    for (var i = 0; i < all.length; i++) { if (('' + all[i].textContent).replace(/[\s　]/g, '') === 'AI生成') last = all[i]; }
    return last;
  }
  function nonSummaryCyans() { // フォーマット欄の候補（サマリー側は除く）
    var all = document.querySelectorAll('div'), out = [];
    for (var i = 0; i < all.length; i++) {
      var c = '' + (all[i].className || '');
      if (!/text-cyan-600/.test(c)) continue;
      var tx = ('' + all[i].textContent).replace(/[\s　]/g, '');
      if (/ベース|サマリー|タグ/.test(tx)) continue;
      out.push(all[i]);
    }
    return out;
  }
  // 新しい記録のフォーマット欄＝一番最後の AI生成 より前で、一番それに近いフォーマット欄
  function newestFmtTrigger() {
    var ai = lastAIgen(), cy = nonSummaryCyans(), best = null;
    for (var i = 0; i < cy.length; i++) { if (!ai || !aFollowsB(cy[i], ai)) best = cy[i]; }
    return best || (cy.length ? cy[cy.length - 1] : null);
  }
  function fmtLabel() { // 今の新しい記録のフォーマット名
    var trig = newestFmtTrigger();
    return trig ? ('' + trig.textContent).replace(/[\s　]/g, '') : '';
  }
  function findFmtOption(want) { // 開いたメニューから目的の項目を探す
    var li = document.querySelectorAll('li, [role="option"]'), best = null, bl = 1e9;
    for (var j = 0; j < li.length; j++) {
      var tx = ('' + li[j].textContent).replace(/[\s　]/g, '');
      if (tx.indexOf(want) >= 0 && tx.length < bl) { bl = tx.length; best = li[j]; }
    }
    if (best) return best;
    var all = document.querySelectorAll('li,[role="option"],a,span,div,p');
    for (var k = 0; k < all.length; k++) {
      var t2 = ('' + all[k].textContent).replace(/[\s　]/g, '');
      if (t2.indexOf(want) >= 0 && t2.length < bl) { bl = t2.length; best = all[k]; }
    }
    return best;
  }
  async function selectFormat(kind) { // kind: '再診' or '初診'
    var want = ('前田外来' + kind).replace(/[\s　]/g, '');
    var trig = newestFmtTrigger();
    if (!trig) { try { window.__tukusiDiag = { reason: 'cyanなし', cyan: nonSummaryCyans().length, ai: !!lastAIgen() }; console.log('[ツクシ録音]', JSON.stringify(window.__tukusiDiag)); } catch (e) {} return false; }
    clickDeep(trig); await sleep(360);            // メニューを開く
    var opt = findFmtOption(want);
    if (opt) { clickDeep(opt); await sleep(220); return true; }
    clickDeep(trig); await sleep(120);            // 閉じる
    try { window.__tukusiDiag = { reason: '項目なし', want: want, trig: ('' + trig.textContent).replace(/\s+/g, ' ').slice(0, 30) }; console.log('[ツクシ録音]', JSON.stringify(window.__tukusiDiag)); } catch (e) {}
    return false;
  }
  // 失敗したとき、新しい記録のフォーマット一覧を開いておく（先生が選ぶだけにする）
  async function openFormatMenu() {
    var trig = newestFmtTrigger();
    if (trig) { clickDeep(trig); await sleep(150); return true; }
    return false;
  }
  // 新しい記録のサマリー参照をOFF（一番最後の AI生成 の直前にあるトグル）
  function summaryOff() {
    var ai = lastAIgen(), ins = document.querySelectorAll('input[name="autoSaver"]'), target = null;
    for (var i = 0; i < ins.length; i++) { if (!ai || !aFollowsB(ins[i], ai)) target = ins[i]; }
    if (!target && ins.length) target = ins[ins.length - 1];
    if (target && target.checked) {
      var lab = (target.closest && target.closest('label')) || target.parentElement || target;
      try { lab.click(); } catch (e) {}
    }
  }
  function clickAIgen() { // 一番最後の AI生成（＝新しい記録）
    var b = lastAIgen();
    if (b) { clickDeep(b); return true; }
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
    msg('準備中…（新しい記録・フォーマット）', false);
    try {
      clickNewRecord();   // 録音を新しい記録に入れる（溜めない）
      await sleep(900);
      // 録音を始める前にフォーマットを変える（すぐ見える・安心）。失敗しても録音は続け、止めたあとに再挑戦。
      await selectFormat(kind);
      await sleep(250);
      if (fmtLabel().indexOf('前田外来') >= 0) summaryOff();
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
    // アップロードが済んだら、フォーマットを最終確認（開始時に変わっていなければここで再挑戦）してからAI生成
    msg('送っています…（アップロードを確認中）', false);
    var ok = await waitUploaded(name, 30000);
    await sleep(400);
    if (fmtLabel().indexOf('前田外来') < 0) {   // まだ前田外来になっていなければ、もう一度
      await selectFormat(activeKind);
      await sleep(300);
    }
    if (fmtLabel().indexOf('前田外来') < 0) {   // それでもダメ → 生成せず、一覧を開いて知らせる
      try { await openFormatMenu(); } catch (e) {}
      setState('idle');
      msg('⚠️ フォーマットを自動で変えられませんでした。新しい記録の「フォーマット」で『前田外来' + activeKind + '』を選んでから、AI生成を押してください。（録音は送れています）', true);
      return;
    }
    summaryOff();
    await sleep(200);
    clickAIgen();
    setState('idle');
    if (ok) msg('フォーマット：前田外来' + activeKind + '／ AI生成を始めました。出力が出たら「📋 コピー」を押してください。', false);
    else msg('フォーマット：前田外来' + activeKind + '／ AI生成を押しました（アップロードの確認はできませんでした）。出力を確かめてください。', false);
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
  // 新しい記録の枠だけに絞る（前の記録＝過去カルテを拾わないため）。
  // 一番最後の AI生成 から、AI生成 を1つだけ含む一番大きい祖先まで登る＝その1記録分の枠。
  function newestRecordRoot() {
    var ai = lastAIgen();
    if (!ai) return null;
    var best = ai, t = ai;
    for (var i = 0; i < 24 && t && t.parentElement; i++) {
      t = t.parentElement;
      if (t.querySelectorAll('button[title="AI生成"]').length > 1) break; // 別の記録まで含み始めたら行き過ぎ
      best = t;
    }
    return best;
  }
  function grabNote() {
    var root = newestRecordRoot();
    if (!root) return null;                         // 記録がまだ無い＝生成前
    var best = null, bl = 1e9;
    var all = root.querySelectorAll('div, section, article, pre, p, td');
    for (var i = 0; i < all.length; i++) {
      var tx = all[i].innerText || '';
      if (tx.length < 80 || tx.length > 8000) continue;
      if (/指示\]|フォーマット選択|サマリー参照|音声のみでカルテ/.test(tx)) continue; // テンプレ・UIは除外
      var looksKarte = /A\/?P/.test(tx) && /血圧|バイタル|体温|脈拍/.test(tx);
      if (!looksKarte) continue;
      // S・O・A/P の3つの見出しが全部そろっている＝出力の全体（A/P欄だけを取らない）
      var full = /(^|\n)\s*S\s*[)）]?\s*\n/.test(tx) && /\n\s*O\s*[)）]?\s*\n/.test(tx) && /\n\s*A\s*\/\s*P\s*[)）]?\s*(\n|$)/.test(tx);
      var sc = (full ? 0 : 100000) + tx.length;
      if (sc < bl) { bl = sc; best = tx; } // 全体が取れるもののうち一番小さいもの
    }
    return best ? best.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : null;
  }
  // 同期でコピー（ユーザー操作の中で実行＝一番弾かれにくい）
  function copyViaExec(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  // 最後の手段：全選択済みのテキスト枠を出す。Ctrl+C で必ず取れる。
  function showManual(text) {
    var id = 'tukusi-copy-manual';
    var old = document.getElementById(id); if (old) old.remove();
    var d = document.createElement('div'); d.id = id;
    d.style.cssText = 'position:fixed;left:14px;bottom:210px;z-index:2147483100;width:300px;background:#fff;border:3px solid #c62828;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.45);padding:10px;font:13px/1.5 sans-serif;color:#222;';
    d.innerHTML = '<div style="font-weight:bold;color:#c62828;margin-bottom:4px">自動コピーできませんでした</div><div style="margin-bottom:6px">下の枠は<b>全選択済み</b>です。<b>Ctrl+C</b> でコピーしてください。</div>';
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'width:100%;height:170px;box-sizing:border-box;font:12px/1.4 monospace;';
    var btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = '閉じる';
    btn.style.cssText = 'margin-top:8px;border:0;border-radius:6px;padding:6px 14px;background:#c62828;color:#fff;font-weight:bold;cursor:pointer;';
    btn.onclick = function () { d.remove(); };
    d.appendChild(ta); d.appendChild(btn);
    document.body.appendChild(d);
    ta.focus(); ta.select(); try { ta.setSelectionRange(0, text.length); } catch (e) {}
  }
  function copyOk() { msg('コピーしました。モバカルクリニックで「外来カルテに入れる」を押してください。', false); }
  function copyNote() { // async にしない（ユーザー操作の資格を保つ）
    var note = grabNote();
    if (!note) { msg('出力が見つかりませんでした。AI生成が終わってから押してください。', true); return; }
    if (copyViaExec(note)) { copyOk(); return; }                 // ① 同期コピー
    if (navigator.clipboard && navigator.clipboard.writeText) {   // ② clipboard API
      navigator.clipboard.writeText(note).then(copyOk, function () { showManual(note); });
      return;
    }
    showManual(note);                                            // ③ 手動（全選択済み）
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

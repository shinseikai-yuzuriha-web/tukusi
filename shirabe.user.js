// ==UserScript==
// @name         ツクシ 録音して送る（前田）
// @namespace    shinseikai
// @version      2026.12.17.14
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
  // ある要素から「1記録分のパネル」まで登る。
  // ツクシの記録パネルは、隣に別の記録が並んでいる flex-none の枠。
  // 「隣にも flex-none が並んでいる flex-none」で止めれば、複数記録をまとめた外側まで昇り過ぎない。
  function recordPanel(el) {
    var t = el, lastFN = null;
    for (var i = 0; i < 24 && t && t.parentElement; i++) {
      if (/flex-none/.test('' + (t.className || ''))) {
        if (!lastFN) lastFN = t;
        var ch = t.parentElement.children, sibs = 0;
        for (var k = 0; k < ch.length; k++) { if (/flex-none/.test('' + (ch[k].className || ''))) sibs++; }
        if (sibs >= 2) return t;   // 隣に別の記録がある ＝ これが1記録分の枠
      }
      t = t.parentElement;
    }
    // 予備：AI生成とフォーマットを両方含む最小の祖先
    t = el;
    for (var j = 0; j < 24 && t && t.querySelector; j++) {
      if (t.querySelector('button[title="AI生成"]') && t.querySelector('div[class*="text-cyan-600"]')) return t;
      t = t.parentElement;
    }
    return lastFN;
  }
  // 今まさに録音を入れた記録パネルを特定する
  function activePanel(name) {
    // 1) 録音名（録音_... ）が表示されているパネル＝その録音の記録
    if (name) {
      var key = name.replace('.webm', '');
      var els = document.querySelectorAll('div, span, p, li, a');
      for (var i = 0; i < els.length; i++) {
        if (els[i].children.length === 0 && ('' + els[i].textContent).indexOf(key) >= 0) {
          var p = recordPanel(els[i]); if (p) return p;
        }
      }
    }
    // 2) 予備：新しい記録は右端（DOMの最後）にできるので、一番後ろの AI生成 の記録パネル
    //    （clickAIgen も一番後ろの AI生成 を押すので、フォーマットと生成が必ず同じ記録になる）
    var ais = document.querySelectorAll('button[title="AI生成"]');
    if (ais.length) { var pp = recordPanel(ais[ais.length - 1]); if (pp) return pp; }
    return document;
  }
  // そのパネルのフォーマット表示（今選ばれているフォーマット名）
  function fmtLabel(root) {
    root = root || document;
    var all = root.querySelectorAll('div');
    for (var i = 0; i < all.length; i++) {
      var c = '' + (all[i].className || '');
      if (/text-cyan-600/.test(c) && /(^|\s)block(\s|$)/.test(c)) {
        var tx = ('' + all[i].textContent).replace(/[\s　]/g, '');
        if (/ベース|サマリー|タグ/.test(tx)) continue; // サマリー選択は飛ばす
        return tx;
      }
    }
    return '';
  }
  // このパネル内の「フォーマットを選ぶ所」の候補（厳しめ→ゆるめの順に探す）。サマリー側は飛ばす。
  function fmtCands(root) {
    root = root || document;
    var all = root.querySelectorAll('div'), strict = [], loose = [];
    for (var i = 0; i < all.length; i++) {
      var c = '' + (all[i].className || '');
      if (!/text-cyan-600/.test(c)) continue;
      var curtx = ('' + all[i].textContent).replace(/[\s　]/g, '');
      if (/ベース|サマリー|タグ/.test(curtx)) continue;
      loose.push(all[i]);
      if (/(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) strict.push(all[i]);
    }
    return strict.length ? strict : loose;
  }
  // メニューの中から目的のフォーマット項目を探す（li/role=option を優先、無ければ最小の一致要素）
  function findFmtOption(want) {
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
  async function selectFormat(kind, root) { // kind: '再診' or '初診' ／ root: その記録パネル
    root = root || document;
    var want = ('前田外来' + kind).replace(/[\s　]/g, '');
    var cands = fmtCands(root);
    for (var t = 0; t < cands.length; t++) {
      clickDeep(cands[t]);           // メニューを開く
      await sleep(340);
      var opt = findFmtOption(want);
      if (opt) { clickDeep(opt); await sleep(200); return true; }
      clickDeep(cands[t]);           // 閉じて次へ
      await sleep(120);
    }
    // 診断用：何が見えていたかを控える（外れたときに原因を特定できるように）
    try {
      var info = cands.map(function (e) { return ('' + e.textContent).replace(/\s+/g, ' ').slice(0, 30); });
      window.__tukusiDiag = { want: want, candCount: cands.length, candTexts: info };
      console.log('[ツクシ録音] フォーマット候補:', JSON.stringify(window.__tukusiDiag));
    } catch (e) {}
    return false;
  }
  // 失敗したときに、その記録のフォーマット一覧を開いておく（先生が選ぶだけにする）
  async function openFormatMenu(root) {
    var cands = fmtCands(root);
    if (cands.length) { clickDeep(cands[cands.length - 1]); await sleep(150); return true; }
    return false;
  }
  function summaryOff(root) {
    root = root || document;
    var ins = root.querySelectorAll('input[name="autoSaver"]');
    for (var i = 0; i < ins.length; i++) {
      if (ins[i].checked) {
        var lab = (ins[i].closest && ins[i].closest('label')) || ins[i].parentElement || ins[i];
        try { lab.click(); } catch (e) {}
      }
    }
  }
  function clickAIgen(root) {
    root = root || document;
    var bs = root.querySelectorAll('button[title="AI生成"]');
    if (bs.length) { clickDeep(bs[bs.length - 1]); return true; }
    var all = root.querySelectorAll('button'), last = null;
    for (var i = 0; i < all.length; i++) { if (('' + all[i].textContent).replace(/[\s　]/g, '') === 'AI生成') last = all[i]; }
    if (last) { clickDeep(last); return true; }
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
    msg('準備中…（新しい記録）', false);
    try {
      clickNewRecord();   // 録音を新しい記録に入れる（溜めない）
      await sleep(900);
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
    // アップロードが済んで記録に出たら、その記録を狙ってフォーマットを変え、AI生成を押す
    msg('送っています…（アップロードを確認中）', false);
    var ok = await waitUploaded(name, 30000);
    await sleep(400);
    // 今まさに録音を入れた記録パネルを特定（録音名を目印にする）
    var panel = activePanel(name);
    // そのパネルのフォーマットを前田外来◯◯に変える
    var okFmt = await selectFormat(activeKind, panel);
    await sleep(300);
    var now = fmtLabel(panel);
    if (!okFmt || now.indexOf('前田外来') < 0) {
      // 自動で変えられなかった → SOAP等で生成されると困るので、生成しない。
      // 先生が選ぶだけで済むよう、その記録のフォーマット一覧を開いておく。
      try { await openFormatMenu(panel); } catch (e) {}
      setState('idle');
      msg('⚠️ フォーマットの一覧を開きました。『前田外来' + activeKind + '』を押してから、AI生成を押してください。（録音は送れています）', true);
      return;
    }
    summaryOff(panel);
    await sleep(200);
    clickAIgen(panel);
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
    if (done) msg('コピーしました。モバカルクリニックで「外来カルテに入れる」を押してください。', false);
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

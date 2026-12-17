===================================================================
--- 現在のバージョン
+++ 新しいバージョン
@@ -1,8 +1,8 @@
 // ==UserScript==
 // @name         ツクシ 録音して送る（前田）
 // @namespace    shinseikai
-// @version      2026.12.17.15
+// @version      2026.12.17.9
 // @description  再診/初診のワンクリックで、新しい記録・フォーマット選択・サマリー参照OFF・録音・アップロード・AI生成まで自動。コピーも1クリック。
 // @match        https://tukusi.net/*
 // @grant        none
 // @run-at       document-idle
@@ -23,86 +23,72 @@
       if (leaf(els[i]).replace(/[\s　]/g, '') === '新しい記録') { clickDeep(els[i]); return true; }
     }
     return false;
   }
-  // ---- 「順番」で新しい記録を狙う（枠の形に頼らない）----
-  // 新しい記録は右端＝DOMの最後にできる。一番最後の AI生成 を基準に、
-  // そのすぐ前にあるフォーマット欄・サマリー参照を使えば、必ず同じ（新しい）記録になる。
-  function aFollowsB(a, b) { // a が b より後ろ（文書順）なら true
-    try { return !!(b.compareDocumentPosition(a) & 4); } catch (e) { return false; }
+  // フォーマットの選ぶ所（今の値が SOAP でも前田外来でも関係なく、場所で見つける）
+  function findTrigger() {
+    // 新しい記録のパネル（AI生成がある側）に絞って、text-cyan-600 の選択表示を探す
+    var ai = document.querySelector('button[title="AI生成"]');
+    var panel = ai && ai.closest ? ai.closest('[class*="flex-none"]') : null;
+    var scope = panel || document;
+    var ds = scope.querySelectorAll('div');
+    for (var i = 0; i < ds.length; i++) {
+      var c = '' + (ds[i].className || '');
+      if (/text-cyan-600/.test(c) && /(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) return ds[i];
+    }
+    // 予備：前田外来の文字から探す
+    var els = document.querySelectorAll('span, div, button, a');
+    for (var j = 0; j < els.length; j++) { if (leaf(els[j]).indexOf('前田外来') >= 0) return els[j]; }
+    return null;
   }
-  function lastAIgen() {
-    var bs = document.querySelectorAll('button[title="AI生成"]');
-    if (bs.length) return bs[bs.length - 1];
-    var all = document.querySelectorAll('button'), last = null;
-    for (var i = 0; i < all.length; i++) { if (('' + all[i].textContent).replace(/[\s　]/g, '') === 'AI生成') last = all[i]; }
-    return last;
-  }
-  function nonSummaryCyans() { // フォーマット欄の候補（サマリー側は除く）
-    var all = document.querySelectorAll('div'), out = [];
+  function panelOf(el) { var t = el; for (var i = 0; i < 8 && t; i++) { if (/flex-none/.test('' + (t.className || ''))) return t; t = t.parentElement; } return document; }
+  async function selectFormat(kind) { // kind: '再診' or '初診'
+    var want = ('前田外来' + kind).replace(/[\s　]/g, '');
+    // フォーマットの選ぶ所の候補（text-cyan-600 の block relative）。サマリー側は飛ばす。
+    var all = document.querySelectorAll('div'), cands = [];
     for (var i = 0; i < all.length; i++) {
       var c = '' + (all[i].className || '');
-      if (!/text-cyan-600/.test(c)) continue;
-      var tx = ('' + all[i].textContent).replace(/[\s　]/g, '');
-      if (/ベース|サマリー|タグ/.test(tx)) continue;
-      out.push(all[i]);
+      if (/text-cyan-600/.test(c) && /(^|\s)relative(\s|$)/.test(c) && /(^|\s)block(\s|$)/.test(c)) {
+        var curtx = ('' + all[i].textContent).replace(/[\s　]/g, '');
+        if (/ベース|サマリー|タグ/.test(curtx)) continue; // サマリー選択は飛ばす
+        cands.push(all[i]);
+      }
     }
-    return out;
-  }
-  // 新しい記録のフォーマット欄＝一番最後の AI生成 より前で、一番それに近いフォーマット欄
-  function newestFmtTrigger() {
-    var ai = lastAIgen(), cy = nonSummaryCyans(), best = null;
-    for (var i = 0; i < cy.length; i++) { if (!ai || !aFollowsB(cy[i], ai)) best = cy[i]; }
-    return best || (cy.length ? cy[cy.length - 1] : null);
-  }
-  function fmtLabel() { // 今の新しい記録のフォーマット名
-    var trig = newestFmtTrigger();
-    return trig ? ('' + trig.textContent).replace(/[\s　]/g, '') : '';
-  }
-  function findFmtOption(want) { // 開いたメニューから目的の項目を探す
-    var li = document.querySelectorAll('li, [role="option"]'), best = null, bl = 1e9;
-    for (var j = 0; j < li.length; j++) {
-      var tx = ('' + li[j].textContent).replace(/[\s　]/g, '');
-      if (tx.indexOf(want) >= 0 && tx.length < bl) { bl = tx.length; best = li[j]; }
+    for (var t = 0; t < cands.length && t < 8; t++) {
+      clickDeep(cands[t]);           // メニューを開く
+      await sleep(320);
+      var li = document.querySelectorAll('li, [role="option"]');
+      var hasFmt = false, target = null;
+      for (var j = 0; j < li.length; j++) {
+        var tx = ('' + li[j].textContent).replace(/[\s　]/g, '');
+        if (tx.indexOf('前田外来') >= 0) { hasFmt = true; if (tx.indexOf(want) >= 0) target = li[j]; }
+      }
+      if (target) { clickDeep(target); return true; }   // フォーマットのメニューで、目的の項目を押した
+      if (hasFmt) {                                      // フォーマットのメニューだが項目名が少し違う → 一番小さい一致を押す
+        var best = null, bl = 1e9;
+        for (var k = 0; k < li.length; k++) { var t2 = ('' + li[k].textContent).replace(/[\s　]/g, ''); if (t2.indexOf(want) >= 0 && t2.length < bl) { bl = t2.length; best = li[k]; } }
+        if (best) { clickDeep(best); return true; }
+      }
+      clickDeep(cands[t]);           // このメニューは違ったので閉じて次へ
+      await sleep(120);
     }
-    if (best) return best;
-    var all = document.querySelectorAll('li,[role="option"],a,span,div,p');
-    for (var k = 0; k < all.length; k++) {
-      var t2 = ('' + all[k].textContent).replace(/[\s　]/g, '');
-      if (t2.indexOf(want) >= 0 && t2.length < bl) { bl = t2.length; best = all[k]; }
-    }
-    return best;
-  }
-  async function selectFormat(kind) { // kind: '再診' or '初診'
-    var want = ('前田外来' + kind).replace(/[\s　]/g, '');
-    var trig = newestFmtTrigger();
-    if (!trig) { try { window.__tukusiDiag = { reason: 'cyanなし', cyan: nonSummaryCyans().length, ai: !!lastAIgen() }; console.log('[ツクシ録音]', JSON.stringify(window.__tukusiDiag)); } catch (e) {} return false; }
-    clickDeep(trig); await sleep(360);            // メニューを開く
-    var opt = findFmtOption(want);
-    if (opt) { clickDeep(opt); await sleep(220); return true; }
-    clickDeep(trig); await sleep(120);            // 閉じる
-    try { window.__tukusiDiag = { reason: '項目なし', want: want, trig: ('' + trig.textContent).replace(/\s+/g, ' ').slice(0, 30) }; console.log('[ツクシ録音]', JSON.stringify(window.__tukusiDiag)); } catch (e) {}
     return false;
   }
-  // 失敗したとき、新しい記録のフォーマット一覧を開いておく（先生が選ぶだけにする）
-  async function openFormatMenu() {
-    var trig = newestFmtTrigger();
-    if (trig) { clickDeep(trig); await sleep(150); return true; }
-    return false;
-  }
-  // 新しい記録のサマリー参照をOFF（一番最後の AI生成 の直前にあるトグル）
   function summaryOff() {
-    var ai = lastAIgen(), ins = document.querySelectorAll('input[name="autoSaver"]'), target = null;
-    for (var i = 0; i < ins.length; i++) { if (!ai || !aFollowsB(ins[i], ai)) target = ins[i]; }
-    if (!target && ins.length) target = ins[ins.length - 1];
-    if (target && target.checked) {
-      var lab = (target.closest && target.closest('label')) || target.parentElement || target;
-      try { lab.click(); } catch (e) {}
+    var ins = document.querySelectorAll('input[name="autoSaver"]');
+    for (var i = 0; i < ins.length; i++) {
+      if (ins[i].checked) {
+        // input は <label> の中にあり、input を押すと二重に切り替わって戻るので、label（なければスライダー）を押す
+        var lab = (ins[i].closest && ins[i].closest('label')) || ins[i].parentElement || ins[i];
+        try { lab.click(); } catch (e) {}
+      }
     }
   }
-  function clickAIgen() { // 一番最後の AI生成（＝新しい記録）
-    var b = lastAIgen();
+  function clickAIgen() {
+    var b = document.querySelector('button[title="AI生成"]');
     if (b) { clickDeep(b); return true; }
+    var all = document.querySelectorAll('button');
+    for (var i = 0; i < all.length; i++) { if (('' + all[i].textContent).replace(/[\s　]/g, '') === 'AI生成') { clickDeep(all[i]); return true; } }
     return false;
   }
 
   // ---- 録音（メモリの中だけ。PCに保存しない） ----
@@ -113,16 +99,17 @@
   async function start(kind) {
     if (state !== 'idle') return;
     activeKind = kind;
     setState('setup');
-    msg('準備中…（新しい記録・フォーマット）', false);
+    msg('準備中…（新しい記録・フォーマット・サマリー参照）', false);
     try {
-      clickNewRecord();   // 録音を新しい記録に入れる（溜めない）
+      clickNewRecord();
       await sleep(900);
-      // 録音を始める前にフォーマットを変える（すぐ見える・安心）。失敗しても録音は続け、止めたあとに再挑戦。
       await selectFormat(kind);
-      await sleep(250);
-      if (fmtLabel().indexOf('前田外来') >= 0) summaryOff();
+      await sleep(300);
+      var trig = findTrigger();
+      summaryOff();
+      await sleep(150);
     } catch (e) {}
     try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
     catch (e) { setState('idle'); msg('マイクが使えませんでした。マイクのテストページで確かめてください。', true); return; }
     chunks = [];
@@ -149,28 +136,16 @@
     setState('send');
     var name;
     try { name = deliver(blob); }
     catch (e) { setState('idle'); msg('音声を渡せませんでした。手の「音声アップロード」で送ってください。', true); return; }
-    // アップロードが済んだら、フォーマットを最終確認（開始時に変わっていなければここで再挑戦）してからAI生成
-    msg('送っています…（アップロードを確認中）', false);
+    // アップロードが済んで記録に出たら、AI生成を押す
+    msg('送っています…（アップロードが終わるとAI生成します）', false);
     var ok = await waitUploaded(name, 30000);
-    await sleep(400);
-    if (fmtLabel().indexOf('前田外来') < 0) {   // まだ前田外来になっていなければ、もう一度
-      await selectFormat(activeKind);
-      await sleep(300);
-    }
-    if (fmtLabel().indexOf('前田外来') < 0) {   // それでもダメ → 生成せず、一覧を開いて知らせる
-      try { await openFormatMenu(); } catch (e) {}
-      setState('idle');
-      msg('⚠️ フォーマットを自動で変えられませんでした。新しい記録の「フォーマット」で『前田外来' + activeKind + '』を選んでから、AI生成を押してください。（録音は送れています）', true);
-      return;
-    }
-    summaryOff();
-    await sleep(200);
+    var trig = findTrigger();
     clickAIgen();
     setState('idle');
-    if (ok) msg('フォーマット：前田外来' + activeKind + '／ AI生成を始めました。出力が出たら「📋 コピー」を押してください。', false);
-    else msg('フォーマット：前田外来' + activeKind + '／ AI生成を押しました（アップロードの確認はできませんでした）。出力を確かめてください。', false);
+    if (ok) msg('AI生成を始めました。出力が出たら「📋 コピー」を押してください。', false);
+    else msg('AI生成を押しました（アップロードの確認はできませんでした）。出力を確かめてください。', false);
   }
   function waitUploaded(name, ms) {
     return new Promise(function (resolve) {
       var t0 = Date.now();
@@ -225,9 +200,9 @@
         var ta = document.createElement('textarea'); ta.value = note; ta.style.position = 'fixed'; ta.style.opacity = '0';
         document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done = true;
       } catch (e) {}
     }
-    if (done) msg('コピーしました。モバカルクリニックで「外来カルテに入れる」を押してください。', false);
+    if (done) msg('コピーしました。モバカルで「外来カルテに入れる」を押してください。', false);
     else msg('コピーできませんでした。出力をドラッグしてコピーしてください。', true);
   }
 
   // ---- 画面 ----
@@ -282,5 +257,5 @@
   }
   if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUI);
   else addUI();
   setInterval(addUI, 2000);
-})();
\ No newline at end of file
+})();

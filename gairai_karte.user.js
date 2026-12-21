// ==UserScript==
// @name         外来カルテにツクシの文を入れる（前田）
// @namespace    shinseikai
// @version      2026.12.21.1
// @description  ツクシの出力を、モバカルクリニックの外来カルテ（バイタル・診療記録）に入れる。前の＃は左の診療録から写す。保存は自分で押す。
// @match        https://c1.movacal.net/*
// @grant        none
// @noframes
// @run-at       document-idle
// @updateURL    https://shinseikai-yuzuriha-web.github.io/tukusi/gairai_karte.user.js
// @downloadURL  https://shinseikai-yuzuriha-web.github.io/tukusi/gairai_karte.user.js
// ==/UserScript==
// 患者の情報はこのPCの画面の中だけで扱い、外には送りません。
(function () {
  'use strict';
  function runCore() {
    (function () {
      var TITLE = '外来カルテにツクシの文を入れる';
      function findDoc(w) {
        try { if (w.document.getElementById('outer-pt-karte-view-objective')) return w.document; } catch (e) {}
        for (var i = 0; i < w.frames.length; i++) { var d = findDoc(w.frames[i]); if (d) return d; }
        return null;
      }
      var doc = findDoc(window.top);
      if (!doc) { alert(TITLE + '\n\nモバカルクリニックのカルテ画面が見つかりません。患者さんのカルテを開いてから使ってください。'); return; }
      var win = doc.defaultView;
      var ta = doc.getElementById('outer-pt-karte-view-objective');
      var noteEditor = ta.parentNode.querySelector('.note-editor') || doc.querySelector('.note-editor');
      var ed = noteEditor ? noteEditor.querySelector('.note-editable') : null;
      if (!ed) { alert(TITLE + '\n\n診療記録の欄が見つかりません。'); return; }
    
      function htmlToText(el) {
        var out = '';
        (function walk(n) {
          for (var c = n.firstChild; c; c = c.nextSibling) {
            if (c.nodeType === 3) out += c.nodeValue;
            else if (c.nodeType === 1) {
              var t = c.tagName;
              if (t === 'BR') { out += '\n'; continue; }
              var block = (t === 'DIV' || t === 'P');
              if (block && out && out.slice(-1) !== '\n') out += '\n';
              walk(c);
              if (block && out.slice(-1) !== '\n') out += '\n';
            }
          }
        })(el);
        return out.replace(/ /g, ' ');
      }
      function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
      function trimBlank(a) {
        while (a.length && !a[0].trim()) a.shift();
        while (a.length && !a[a.length - 1].trim()) a.pop();
        return a;
      }
    
      // ---- ツクシの文を読む ----
      function parseTukusi(raw) {
        var lines = raw.replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return !/^\s*【AI下書き/.test(l); });
        var text = lines.join('\n');
        var r = { vital: {} };
        var m;
        var head = text.split(/\n\s*S\s*\n/)[0];
        if ((m = head.match(/体温\s*[：:]\s*([\d.]+)/))) r.vital.bt = m[1];
        if ((m = head.match(/血圧\s*[：:]\s*(\d+)\s*\/\s*(\d+)/))) { r.vital.bpHigh = m[1]; r.vital.bpLow = m[2]; }
        if ((m = head.match(/脈拍\s*[：:]\s*(\d+)/))) r.vital.pr = m[1];
        if ((m = head.match(/SpO2\s*[：:]\s*(\d+)/i))) r.vital.o2 = m[1];
        // SpO2の後ろのかっこ（RA、nasal (1L/min) など）。値が「記載なし」でも備考は入れる
        if ((m = head.match(/SpO2\s*[：:][^\n(（]*[（(](.*)[)）]/i))) r.vital.o2comment = m[1].trim();
        if ((m = head.match(/呼吸数\s*[：:]\s*(\d+)/))) r.vital.kokyusu = m[1];
        if ((m = head.match(/体重\s*[：:]\s*([\d.]+)/))) r.vital.weight = m[1];
    
        var sec = null, S = [], O = [], AP = [], G = [];
        lines.forEach(function (l) {
          var t = l.trim();
          if (/^S\s*[)）]?$/.test(t)) { sec = S; return; }
          if (/^O\s*[)）]?$/.test(t)) { sec = O; return; }
          if (/^A\s*\/\s*P\s*[)）]?$/.test(t)) { sec = AP; return; }
          if (/^【\s*居宅療養管理指導\s*】$/.test(t)) { sec = G; return; }
          if (sec) sec.push(l.replace(/\s+$/, ''));
        });
        r.S = trimBlank(S);
        r.O = trimBlank(O).filter(function (l) { return l.trim(); });
        r.AP = trimBlank(AP.filter(function (l) { return l.trim() !== '記載なし'; }));
        r.G = trimBlank(G);
        return r;
      }
    
      function norm(x) { return (x || '').replace(/[\s　]/g, ''); }
      function contains(big, small) { return norm(big).indexOf(norm(small)) >= 0; }
    
      function oKey(l) {
        var m = l.match(/^\s*([^:：]+?)\s*[:：]\s*(.*)$/);
        if (!m) return null;
        return { key: m[1].replace(/[.．\s]/g, '').toLowerCase(), label: m[1], value: m[2] };
      }
    
      // ---- 準備カルテの所見とまぜる ----
      function merge(cur, t, notes) {
        var lines = cur.replace(/\r\n?/g, '\n').split('\n');
        var idx = { S: -1, O: -1, AP: -1 };
        lines.forEach(function (l, i) {
          var s = l.trim();
          if (idx.S < 0 && /^S\s*[)）]?$/.test(s)) idx.S = i;
          else if (idx.O < 0 && /^O\s*[)）]?$/.test(s)) idx.O = i;
          else if (idx.AP < 0 && /^A\s*\/\s*P\s*[)）]?$/.test(s)) idx.AP = i;
        });
        var ok = idx.S >= 0 && idx.O > idx.S && idx.AP > idx.O;
        var pre = [], curS = [], curO = [], curAP = [];
        if (ok) {
          pre = lines.slice(0, idx.S);
          curS = lines.slice(idx.S + 1, idx.O);
          curO = lines.slice(idx.O + 1, idx.AP);
          curAP = lines.slice(idx.AP + 1);
        } else if (cur.trim()) {
          notes.push('準備カルテの所見に S) O) A/P) の見出しが見つからなかったので、今の文の下に足しました。');
          pre = lines;
        }
    
        // S より上：前の直接送信の名残（AI下書きの行・バイタルの行）は消す
        pre = pre.filter(function (l) {
          return !/^\s*【AI下書き/.test(l) && !/^\s*(体温|血圧|脈拍|SpO2)\s*[：:]/i.test(l);
        });
        // S：先生がもう書いていたらそれを残し、その下にツクシの文を足す（同じ文がもう入っていれば足さない）
        var keepS = trimBlank(curS.slice()), newS;
        if (!keepS.length) newS = t.S.slice();
        else if (!t.S.length || contains(keepS.join('\n'), t.S.join('\n'))) { newS = keepS; if (t.S.length) notes.push('S：同じ文がもう入っていたので足していません。'); }
        else { newS = keepS.concat([''], t.S); notes.push('S：先生が書いた文を残し、その下にツクシの文を足しました。'); }
    
        // O：話に出た項目だけ差し替え
        var newO = trimBlank(curO.slice());
        var added = [], replaced = [];
        t.O.forEach(function (l) {
          var k = oKey(l);
          if (!k) { newO.push(l.trim()); added.push(l.trim()); return; }
          if (!k.value.trim() || k.value.trim() === '記載なし') return;
          var hit = -1;
          for (var i = 0; i < newO.length; i++) { var c = oKey(newO[i]); if (c && c.key === k.key) { hit = i; break; } }
          if (hit >= 0) {
            var sepM = newO[hit].match(/^(\s*[^:：]+?\s*[:：])/);
            newO[hit] = sepM[1] + k.value.trim();
            replaced.push(k.label);
          } else {
            newO.push(k.label + '：' + k.value.trim());
            added.push(k.label);
          }
        });
        if (replaced.length) notes.push('O で差し替え：' + replaced.join('、'));
        if (added.length) notes.push('O に追加（前回にない項目）：' + added.join('、'));
    
        // A/P：＃の一覧は残し、文はツクシに置き換え
        var seen = {};
        var sharp = curAP.filter(function (l) {
          if (!/^\s*[#＃]/.test(l)) return false;
          var k = l.replace(/[\s　]/g, '').replace(/^#/, '＃');
          if (seen[k]) return false;   // 同じ＃が2回あれば1つにする
          seen[k] = 1;
          return true;
        });
        // ツクシの文に＃が入っていたら、準備カルテの＃と二重にならないよう外す（準備カルテに＃がないときは残す）
        if (sharp.length) t.AP = trimBlank(t.AP.filter(function (l) { return !/^\s*[#＃]/.test(l); }));
        var newAP = sharp.slice();
        if (newAP.length && t.AP.length) newAP.push('');
        newAP = newAP.concat(t.AP);
    
        var out = trimBlank(pre.slice());
        if (out.length) out.push('');
        out.push('S)'); out = out.concat(newS); out.push('', '');
        out.push('O)'); out = out.concat(newO); out.push('', '');
        out.push('A/P)'); out = out.concat(newAP);
        return out.join('\n');
      }
    
    
    
      // 先生がもう書いている欄と混ぜる（先生の文はすべて残す）
      function mergeDoctor(cur, t, notes) {
        var sec = { pre: [], S: [], O: [], AP: [], G: [] }, now = 'pre', seen = {};
        cur.replace(/\r\n?/g, '\n').split('\n').forEach(function (l) {
          var x = l.trim();
          if (/^S\s*[)）]$/.test(x)) { now = 'S'; seen.S = 1; return; }
          if (/^O\s*[)）]$/.test(x)) { now = 'O'; seen.O = 1; return; }
          if (/^A\s*\/\s*P\s*[)）]$/i.test(x)) { now = 'AP'; seen.AP = 1; return; }
          if (/^【\s*居宅療養管理指導\s*】$/.test(x)) { now = 'G'; seen.G = 1; return; }
          sec[now].push(l.replace(/\s+$/, ''));
        });
        if (!seen.S && !seen.O && !seen.AP && !seen.G) { sec.S = sec.pre; sec.pre = []; }  // 見出しなしで書いた文はSとして扱う
        sec.pre = sec.pre.filter(function (l) { return !/^\s*【AI下書き/.test(l) && !/^\s*(体温|血圧|脈拍|SpO2|体重)\s*[：:]/i.test(l); });
        var S = trimBlank(sec.S), O = trimBlank(sec.O), AP = trimBlank(sec.AP);
        // S：先生の文の下にツクシの文
        if (t.S.length && !contains(S.join('\n'), t.S.join('\n'))) { S = S.length ? S.concat([''], t.S) : t.S.slice(); if (sec.S.join('').trim()) notes.push('S：先生が書いた文の下にツクシの文を足しました'); }
        // O：先生が書いた項目はそのまま。ない項目だけツクシから足す
        if (!O.length) O = t.O.slice();
        else {
          var have = {}; O.forEach(function (l) { var k = oKey(l); if (k) have[k.key] = 1; });
          var add = t.O.filter(function (l) { var k = oKey(l); return k && !have[k.key] && k.value.trim() !== '記載なし'; });
          if (add.length) { O = O.concat(add); notes.push('O：先生の所見は残し、ない項目だけ足しました'); }
        }
        // A/P：＃は先生の分があればそれ、なければツクシ（前のカルテ）の分。文は先生の下にツクシの文
        var dSharp = AP.filter(function (l) { return /^\s*[#＃]/.test(l); });
        var dText = trimBlank(AP.filter(function (l) { return !/^\s*[#＃]/.test(l); }));
        var tSharp = [], tText = [], inSharp = true;
        t.AP.forEach(function (l) { if (inSharp && (/^\s*[#＃]/.test(l) || (tSharp.length && l.trim()))) tSharp.push(l); else { inSharp = false; tText.push(l); } });
        tText = trimBlank(tText);
        var sharp = dSharp.length ? AP.slice(0, AP.indexOf(dSharp[dSharp.length - 1]) + 1).filter(function (l) { return l.trim(); }) : tSharp;
        if (dSharp.length) dText = trimBlank(AP.slice(AP.indexOf(dSharp[dSharp.length - 1]) + 1));
        var text = dText.slice();
        if (tText.length && !contains(text.join('\n'), tText.join('\n'))) text = text.length ? text.concat([''], tText) : tText;
        var outAP = sharp.length ? sharp.concat(text.length ? [''] : [], text) : text;
        notes.push('所見：先生が書いた文は残して、ツクシの文を足しました');
        // 居宅療養管理指導：先生の文を残し、ツクシの分を足す
        var G = trimBlank(sec.G);
        if (t.G && t.G.length) {
          var gAdd = t.G.filter(function (l) { return l.trim() && !contains(G.join('\n'), l); });
          if (gAdd.length) { G = G.length ? G.concat(gAdd) : t.G.slice(); if (seen.G) notes.push('【居宅療養管理指導】：元の文を残して、ツクシの分を足しました'); }
          else if (seen.G) notes.push('【居宅療養管理指導】：ツクシの分はもう入っていました');
        }
        var out = trimBlank(sec.pre.slice());
        if (out.length) out.push('');
        var res = out.concat(['S)'], S, [''], ['O)'], O, [''], ['A/P)'], outAP);
        if (G.length) res = res.concat(['', '【居宅療養管理指導】'], G);
        return res.join('\n');
      }
    
      // ---- 欄の読み書き ----
      function vin(key) { return noteEditor.querySelector('input[data-json="' + key + '"]') || doc.querySelector('input[data-json="' + key + '"]'); }
      function fire(e) {
        ['input', 'change', 'blur'].forEach(function (t) { e.dispatchEvent(new Event(t, { bubbles: true })); });
        try { if (win.jQuery) win.jQuery(e).trigger('change'); } catch (x) {}
      }
      function getHtml() {
        try { if (win.jQuery && win.jQuery.fn.summernote) return win.jQuery(ta).summernote('code'); } catch (e) {}
        return ed.innerHTML;
      }
      function setHtml(html) {
        var ok = false;
        try { if (win.jQuery && win.jQuery.fn.summernote) { win.jQuery(ta).summernote('code', html); ok = true; } } catch (e) {}
        if (!ok || !ed.textContent.trim()) { ed.innerHTML = html; ta.value = html; ed.dispatchEvent(new Event('input', { bubbles: true })); fire(ta); }
      }
      function textToHtml(t) { return t.split('\n').map(function (l) { return '<p>' + (l ? esc(l) : '<br>') + '</p>'; }).join(''); }
    
      // ---- 左の「診療録」から、＃がある一番新しいカルテの＃のまとまりを拾う ----
      function pastSharp() {
        var blocks = doc.querySelectorAll('div[name="objective"].hospui-objective');
        for (var i = 0; i < blocks.length; i++) {
          var lines = htmlToText(blocks[i]).replace(/\r\n?/g, '\n').split('\n');
          var st = -1;
          for (var j = 0; j < lines.length; j++) if (/^\s*[#＃]/.test(lines[j])) { st = j; break; }
          if (st < 0) continue;
          var out = [];
          for (var k = st; k < lines.length; k++) {
            if (!lines[k].trim()) break;
            if (/^\s*(S|O|A\s*\/\s*P|a\s*\/\s*p)\s*[)）]/.test(lines[k])) break;
            out.push(lines[k].replace(/\s+$/, ''));
          }
          return out;
        }
        return [];
      }
    
      var SNAP_KEYS = ['vital_bt', 'vital_bpl', 'vital_bph', 'vital_spo2', 'vital_wt', 'vital_bpm', 'vital_ht'];
      function snapshot() { var s = { html: getHtml(), v: {} }; SNAP_KEYS.forEach(function (k) { var e = vin(k); if (e) s.v[k] = e.value; }); return s; }
      function restore(s) { setHtml(s.html); Object.keys(s.v).forEach(function (k) { var e = vin(k); if (e) { e.value = s.v[k]; fire(e); } }); }
    
      function parseVitals(text) {
        var head = text.split(/\n\s*S\s*[)）]?\s*\n/)[0], v = {}, m;
        if ((m = head.match(/体温\s*[：:]\s*([\d.]+)/))) v.vital_bt = m[1];
        if ((m = head.match(/血圧\s*[：:]\s*(\d+)\s*[\/／]\s*(\d+)/))) { v.vital_bpl = m[1]; v.vital_bph = m[2]; }
        if ((m = head.match(/脈拍\s*[：:]\s*(\d+)/))) v.vital_bpm = m[1];
        if ((m = head.match(/SpO2\s*[：:]\s*(\d+)/i))) v.vital_spo2 = m[1];
        if ((m = head.match(/体重\s*[：:]\s*([\d.]+)/))) v.vital_wt = m[1];
        if ((m = head.match(/身長\s*[：:]\s*([\d.]+)/))) v.vital_ht = m[1];
        return v;
      }
      var LABEL = { vital_bt: '体温', vital_bpl: '血圧', vital_bph: '', vital_bpm: '脈拍', vital_spo2: 'SpO2', vital_wt: '体重', vital_ht: '身長' };
    
      function apply(raw) {
        var t = parseTukusi(raw), notes = [];
        if (!t.S.length && !t.O.length && !t.AP.length) return { ok: false, notes: ['ツクシの文の見出し（S) / O) / A/P)）が見つかりません。'] };
        // バイタル：空の欄にだけ入れる
        var v = parseVitals(raw.replace(/\r\n?/g, '\n')), put = [], kept = [];
        Object.keys(v).forEach(function (k) {
          var e = vin(k); if (!e) return;
          if (e.value.trim()) { if (LABEL[k]) kept.push(LABEL[k]); return; }
          e.value = v[k]; fire(e); if (LABEL[k]) put.push(LABEL[k]);
        });
        notes.push('バイタル：' + (put.length ? put.join('、') + ' を入れました' : '入れたものなし'));
        if (kept.length) notes.push('バイタル：' + kept.join('、') + ' は先生の入力を残しました');
        // ＃：ツクシの文にも、今の欄にもなければ、前のカルテから拾う
        var curText = htmlToText((function () { var d = doc.createElement('div'); d.innerHTML = getHtml(); return d; })());
        var hasSharpNow = /^\s*[#＃]/m.test(curText), hasSharpT = t.AP.some(function (l) { return /^\s*[#＃]/.test(l); });
        if (!hasSharpNow && !hasSharpT) {
          var ps = pastSharp();
          if (ps.length) { t.AP = ps.concat([''], t.AP); notes.push('＃：前のカルテから ' + ps.length + ' 行を写しました'); }
          else notes.push('＃：前のカルテに＃が見つかりませんでした');
        }
        var merged;
        if (!curText.trim()) {
          // 欄が空：ツクシの文をそのままの形で入れる
          merged = ['S)'].concat(t.S, [''], ['O)'], t.O, [''], ['A/P)'], t.AP).join('\n');
          if (t.G && t.G.length) { merged += '\n\n【居宅療養管理指導】\n' + t.G.join('\n'); notes.push('【居宅療養管理指導】を入れました'); }
          notes.push('所見：空の欄にツクシの文を入れました');
        } else {
          merged = mergeDoctor(curText, t, notes);   // 居宅療養の足し込みも mergeDoctor の中で行う
        }
        merged = merged.replace(/\n{3,}/g, '\n\n');
        setHtml(textToHtml(merged));
        return { ok: true, notes: notes };
      }
    
      // ---- 画面 ----
      var old = doc.getElementById('tukusi-gairai-box'); if (old) old.remove();
      var box = doc.createElement('div'); box.id = 'tukusi-gairai-box';
      box.style.cssText = 'position:fixed;top:20px;right:20px;width:440px;max-width:90vw;z-index:2147483000;background:#fff;border:2px solid #2b7a78;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.3);padding:12px;font:13px/1.5 sans-serif;color:#222;';
      doc.body.appendChild(box);
      var BTN = 'border:0;border-radius:4px;padding:6px 14px;font-size:13px;';
      function showResult(notes, snap) {
        box.innerHTML = '<div style="font-weight:bold;margin-bottom:6px">✅ ツクシの文を入れました</div><div id="tg-out" style="font-size:12px;white-space:pre-wrap"></div>' +
          '<div style="margin-top:10px;text-align:right"><button id="tg-undo" type="button" style="' + BTN + 'background:#eee;margin-right:8px">元に戻す</button><button id="tg-close" type="button" style="' + BTN + 'background:#2b7a78;color:#fff">閉じる</button></div>';
        doc.getElementById('tg-out').textContent = notes.join('\n') + '\n\n中身を確かめてから保存してください。（まだ保存されていません）';
        doc.getElementById('tg-close').onclick = function () { box.remove(); };
        doc.getElementById('tg-undo').onclick = function () { restore(snap); box.innerHTML = '<div style="font-weight:bold">↩ 入れる前の状態に戻しました</div>'; setTimeout(function () { box.remove(); }, 2500); };
      }
      function run(txt) {
        var snap = snapshot(), r = apply(txt);
        if (!r.ok) { showPaste(r.notes.join('\n')); return; }
        showResult(r.notes, snap);
      }
      function showPaste(why) {
        box.innerHTML = '<div style="font-weight:bold;margin-bottom:6px">' + TITLE + '</div><div style="font-size:12px;color:#a33;margin-bottom:4px;white-space:pre-wrap">' + (why || '') + '</div>' +
          '<div style="font-size:12px;color:#555;margin-bottom:6px">Slackのツクシの文を全部コピーして、下に貼ってください。</div>' +
          '<textarea id="tg-in" style="width:100%;height:200px;box-sizing:border-box;font-size:12px"></textarea>' +
          '<div style="margin-top:8px;text-align:right"><button id="tg-close" type="button" style="' + BTN + 'background:#eee;margin-right:8px">閉じる</button><button id="tg-go" type="button" style="' + BTN + 'background:#2b7a78;color:#fff">入れる</button></div>';
        var inp = doc.getElementById('tg-in'); inp.focus();
        doc.getElementById('tg-close').onclick = function () { box.remove(); };
        doc.getElementById('tg-go').onclick = function () { if (inp.value.trim()) run(inp.value); };
      }
      function looksTukusi(x) { var t = parseTukusi(x || ''); return t.S.length || t.O.length || t.AP.length; }
      box.innerHTML = '<div>コピーした文を読んでいます…</div>';
      var cb = null;
      try { cb = window.top.navigator.clipboard; } catch (e) {}
      if (!cb || !cb.readText) { try { cb = win.navigator.clipboard; } catch (e) {} }
      if (cb && cb.readText) {
        cb.readText().then(function (x) { if (looksTukusi(x)) run(x); else showPaste('コピーしてある文がツクシの文ではありませんでした。'); })
          .catch(function () { showPaste('コピーした文を自動で読めませんでした（ブラウザの許可が必要です）。'); });
      } else showPaste('');
    })();
  }
  // ボタンの大きさ（小・中・大）。選ぶとこのPCに保存される。
  var SIZES = [
    { n: '小', pad: '6px 12px', fs: 12, br: 8, bd: 2 },
    { n: '中', pad: '10px 20px', fs: 16, br: 10, bd: 2 },
    { n: '大', pad: '16px 28px', fs: 22, br: 14, bd: 4 }
  ];
  function loadSizeIdx() {
    try { var v = parseInt(localStorage.getItem('tukusi_gairai_btnsize'), 10); if (v >= 0 && v < SIZES.length) return v; } catch (e) {}
    return 0; // 既定は「小」
  }
  function saveSizeIdx(i) { try { localStorage.setItem('tukusi_gairai_btnsize', '' + i); } catch (e) {} }
  function applySize(b, i) {
    var s = SIZES[i];
    b.style.padding = s.pad;
    b.style.font = 'bold ' + s.fs + 'px sans-serif';
    b.style.borderRadius = s.br + 'px';
    b.style.borderWidth = s.bd + 'px';
  }
  function addBtn() {
    if (document.getElementById('tukusi-gairai-wrap')) return;
    if (!document.body) return;
    var idx = loadSizeIdx();

    var wrap = document.createElement('div');
    wrap.id = 'tukusi-gairai-wrap';
    wrap.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147482000;display:flex;align-items:flex-end;gap:6px;';

    var b = document.createElement('button');
    b.id = 'tukusi-gairai-btn';
    b.type = 'button';
    b.textContent = '外来カルテに入れる';
    b.title = 'ツクシの文をコピーしてから押してください';
    b.style.cssText = 'background:#ff6a00;color:#fff;border:2px solid #fff;border-style:solid;border-radius:9px;padding:8px 16px;font:bold 14px sans-serif;letter-spacing:.5px;box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer;';
    applySize(b, idx);
    b.onmouseover = function () { b.style.background = '#e55300'; };
    b.onmouseout = function () { b.style.background = '#ff6a00'; };
    b.addEventListener('click', function () { runCore(); });

    // 大きさ切り替え（クリックで 小→中→大→小）
    var g = document.createElement('button');
    g.id = 'tukusi-gairai-size';
    g.type = 'button';
    g.textContent = '大きさ:' + SIZES[idx].n;
    g.title = 'クリックするとボタンの大きさが変わります（小→中→大）。選んだ大きさはこのPCに記憶します。';
    g.style.cssText = 'background:#fff;color:#ff6a00;border:1px solid #ff6a00;border-radius:7px;padding:3px 7px;font:bold 11px sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer;opacity:.9;';
    g.addEventListener('click', function (e) {
      e.stopPropagation();
      idx = (idx + 1) % SIZES.length;
      applySize(b, idx);
      saveSizeIdx(idx);
      g.textContent = '大きさ:' + SIZES[idx].n;
    });

    wrap.appendChild(g);
    wrap.appendChild(b);
    document.body.appendChild(wrap);
  }
  addBtn();
  setInterval(addBtn, 1500);
})();

// ==UserScript==
// @name         ツクシ→モバカルクリニック入力（前田）
// @namespace    shinseikai
// @version      2026.12.11.1
// @description  Slackのツクシ出力を、モバカルクリニックの診療記録とバイタルに入れる。A/Pの＃とO)は前回カルテから取る。
// @match        https://c1.movacal.net/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_movacal_clinic.user.js
// @downloadURL  https://shinseikai-yuzuriha-web.github.io/tukusi/tukusi_movacal_clinic.user.js
// ==/UserScript==
(function(){
  function addBtn(){ if(document.getElementById('tukusi-mc-btn'))return;
    var b=document.createElement('button'); b.id='tukusi-mc-btn'; b.textContent='ツクシ入力';
    b.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:8px 14px;border:0;border-radius:20px;background:#2b6cb0;color:#fff;font:bold 13px sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3);cursor:pointer';
    b.onclick=function(){ window.__tukusiMC_auto=false; if(!window.__tukusiMC){ CORE(); } window.__tukusiMC.start(); };
    document.body.appendChild(b); }
  function CORE(){
(function(){
  var TAG='ツクシ→モバカルクリニック';
  function norm(s){return (s||'').replace(/\r\n?/g,'\n').replace(/ /g,' ');}
  function esc(s){return s.replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}
  function isHead(l,names){l=l.trim().replace(/[)）]$/,'').replace(/^【|】$/g,'');return names.indexOf(l)>=0;}
  function parseOut(t){
    t=norm(t); var lines=t.split('\n'); var sec='top', o={top:[],S:[],O:[],AP:[],SETUMEI:[],KYOTAKU:[],KAZOKU:[]};
    lines.forEach(function(l){
      var s=l.trim();
      if(isHead(s,['S'])){sec='S';return;}
      if(isHead(s,['O'])){sec='O';return;}
      if(isHead(s,['A/P','A／P'])){sec='AP';return;}
      if(/^【?説明・相談の記録】?$/.test(s)){sec='SETUMEI';o.SETUMEI.push('【説明・相談の記録】');return;}
      if(/^【?居宅療養管理指導】?$/.test(s)){sec='KYOTAKU';return;}
      if(/^【?ご家族への連絡事項】?$/.test(s)){sec='KAZOKU';return;}
      o[sec].push(l);
    });
    var v={}, all=o.top.join('\n')+'\n'+o.O.join('\n');
    var m;
    if((m=all.match(/体温[：:]\s*([0-9.]+)/)))v.bt=m[1];
    if((m=all.match(/血圧[：:]\s*([0-9]+)\s*[\/／]\s*([0-9]+)/))){v.bpl=m[1];v.bph=m[2];}
    if((m=all.match(/脈拍[：:]\s*([0-9]+)/)))v.bpm=m[1];
    if((m=all.match(/SpO2[：:]\s*([0-9]+)/i)))v.spo2=m[1];
    if((m=all.match(/SpO2[：:]\s*[0-9]+\s*%\s*(\(.*\)|（.*）)/i)))v.o2=m[1];
    o.O=o.O.filter(function(l){return !/^(体温|脈拍)[：:]/.test(l.trim());});
    o.vital=v; return o;
  }
  function trimBlank(a){while(a.length&&!a[0].trim())a.shift();while(a.length&&!a[a.length-1].trim())a.pop();return a;}
  function findPrev(){
    var ed=document.querySelector('.note-editor');
    var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null);var n;
    while((n=w.nextNode())){
      if(!/A\s*[\/／]\s*P\s*[)）]/.test(n.nodeValue))continue;
      if(ed&&ed.contains(n))continue;
      if(n.parentElement&&n.parentElement.closest('[id^="tukusi-mc"]'))continue;
      var el=n.parentElement;
      for(var i=0;i<8&&el;i++){var tx=el.innerText||'';if(/O\s*[)）]/.test(tx)&&/A\s*[\/／]\s*P/.test(tx))break;el=el.parentElement;}
      if(!el)continue;
      return parsePrev(norm(el.innerText||''));
    }
    return null;
  }
  function parsePrev(t){
    var lines=t.split('\n'),sec='',O=[],AP=[];
    lines.forEach(function(l){var s=l.trim();
      if(/^O\s*[)）]$/.test(s)){sec='O';return;}
      if(/^A\s*[\/／]\s*P\s*[)）]$/.test(s)){sec='AP';return;}
      if(/^S\s*[)）]$/.test(s)||/^【/.test(s)){sec='';return;}
      if(sec==='O'&&s)O.push(s);
      if(sec==='AP'&&/^[#＃]/.test(s))AP.push(s);
    });
    return {O:O,AP:AP};
  }
  function keyOf(l){var m=l.trim().match(/^([A-Za-z.]+)\s*[:：]/);return m?m[1].replace(/\.$/,'').toLowerCase():null;}
  var ORDER=['general','gcs','heent','heart','lung','abd','ext','skin'];
  function mergeO(cur,prev){
    var cm={};cur.forEach(function(l){var k=keyOf(l);if(k&&!/記載なし/.test(l))cm[k]=l.trim();});
    if(!prev||!prev.length)return cur.filter(function(l){return l.trim()&&!/記載なし/.test(l);});
    var pm={},other=[];prev.forEach(function(l){var k=keyOf(l);if(k)pm[k]=l;else other.push(l);});
    var keys=ORDER.slice();Object.keys(pm).concat(Object.keys(cm)).forEach(function(k){if(keys.indexOf(k)<0)keys.push(k);});
    var out=[];keys.forEach(function(k){if(cm[k])out.push(cm[k]);else if(pm[k])out.push(pm[k]);});
    return out.concat(other);
  }
  function build(o,prev){
    var L=[];
    L.push('S)');L=L.concat(trimBlank(o.S.slice()));L.push('');
    L.push('O)');L=L.concat(mergeO(trimBlank(o.O.slice()),prev&&prev.O));L.push('');
    L.push('A/P)');
    var ap=trimBlank(o.AP.slice()), apHash=ap.filter(function(l){return /^[#＃]/.test(l.trim());}), apRest=ap.filter(function(l){return !/^[#＃]/.test(l.trim());});
    var hash=(prev&&prev.AP.length)?prev.AP:apHash.filter(function(l){return !/記載なし/.test(l);});
    L=L.concat(hash); apRest=trimBlank(apRest.filter(function(l){return !/^記載なし$/.test(l.trim());}));
    if(apRest.length){if(hash.length)L.push('');L=L.concat(apRest);}
    if(o.SETUMEI.length){L.push('');L=L.concat(trimBlank(o.SETUMEI.slice()));}
    if(trimBlank(o.KYOTAKU.slice()).length){L.push('');L.push('【居宅療養管理指導】');L=L.concat(trimBlank(o.KYOTAKU.slice()));}
    if(trimBlank(o.KAZOKU.slice()).length){L.push('');L.push('【ご家族への連絡事項】');L=L.concat(trimBlank(o.KAZOKU.slice()));}
    return L;
  }
  function setVal(sel,val){var el=document.querySelector(sel);if(!el||val==null||val==='')return false;el.focus();el.value=val;['input','change','keyup','blur'].forEach(function(e){el.dispatchEvent(new Event(e,{bubbles:true}));});return true;}
  function setEditor(lines){
    var html=lines.map(function(l){return '<p>'+(l.trim()?esc(l):'<br>')+'</p>';}).join('');
    var ta=document.getElementById('outer-pt-karte-view-objective');
    var $=window.jQuery;
    try{if($&&ta&&$(ta).summernote){$(ta).summernote('code',html);$(ta).trigger('summernote.change');return true;}}catch(e){}
    var ed=document.querySelector('.note-editable');
    if(ed){ed.innerHTML=html;ed.dispatchEvent(new Event('input',{bubbles:true}));if(ta){ta.value=html;ta.dispatchEvent(new Event('change',{bubbles:true}));}return true;}
    return false;
  }
  function current(){var ed=document.querySelector('.note-editable');return ed?(ed.innerText||'').trim():'';}
  function run(text){
    var o=parseOut(text);
    if(!o.S.length&&!o.O.length&&!o.AP.length){msg('ツクシの出力（S・O・A/P）が見つかりません。Slackの出力をまるごとコピーしてください。',true);return;}
    if(!document.querySelector('.note-editable')){msg('診療記録の入力欄が見つかりません。カルテを書く画面（新規カルテ・編集）を開いてから押してください。',true);return;}
    if(current()&&!confirm('診療記録にすでに文があります。ツクシの文で置き換えますか？'))return;
    var prev=findPrev(), lines=build(o,prev); setEditor(lines);
    var v=o.vital,n=0;
    if(setVal('[data-json="vital_bt"]',v.bt))n++; if(setVal('[data-json="vital_bph"]',v.bph))n++; if(setVal('[data-json="vital_bpl"]',v.bpl))n++;
    if(setVal('[data-json="vital_bpm"]',v.bpm))n++; if(setVal('[data-json="vital_spo2"]',v.spo2))n++;
    var note=[];
    note.push(prev&&prev.AP.length?'前回カルテの＃を '+prev.AP.length+' 行入れました。':'前回カルテの＃が見つからなかったので、ツクシの出力のまま入れました。');
    if(prev&&prev.O.length)note.push('O) は前回カルテをもとに、今回話した所見だけ書き換えました。');
    if(v.o2&&!/RA/i.test(v.o2))note.push('SpO2の酸素（'+v.o2+'）は欄がないので、必要なら手で書いてください。');
    note.push('内容を確認して、保存・完了はご自分で押してください。');
    msg('入れました（バイタル '+n+' 項目）。\n'+note.join('\n'),false);
  }
  function msg(t,bad){var b=document.getElementById('tukusi-mc-msg');if(!b){b=document.createElement('div');b.id='tukusi-mc-msg';b.style.cssText='position:fixed;right:16px;bottom:70px;z-index:2147483647;max-width:360px;padding:10px 12px;border-radius:8px;font:13px sans-serif;white-space:pre-wrap;box-shadow:0 2px 10px rgba(0,0,0,.25)';document.body.appendChild(b);b.onclick=function(){b.remove();};}
    b.style.background=bad?'#fde8e8':'#e8f6ec';b.style.color=bad?'#9b1c1c':'#14532d';b.textContent=TAG+'\n'+t+'\n（クリックで閉じる）';}
  function pasteBox(){var w=document.createElement('div');w.id='tukusi-mc-box';w.style.cssText='position:fixed;right:16px;bottom:70px;z-index:2147483647;background:#fff;border:2px solid #2b6cb0;border-radius:8px;padding:10px;width:360px;font:13px sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.25)';
    w.innerHTML='<div style="font-weight:bold;margin-bottom:6px">ツクシの出力を貼り付けてください</div><textarea style="width:100%;height:160px;box-sizing:border-box"></textarea><div style="text-align:right;margin-top:6px"><button>閉じる</button></div>';
    document.body.appendChild(w);var ta=w.querySelector('textarea');ta.focus();
    ta.addEventListener('paste',function(){setTimeout(function(){var t=ta.value;w.remove();run(t);},0);});
    w.querySelector('button').onclick=function(){w.remove();};}
  function start(){var mobile=/iPad|iPhone|Macintosh/.test(navigator.userAgent)&&'ontouchend' in document;
    if(!mobile&&navigator.clipboard&&navigator.clipboard.readText){navigator.clipboard.readText().then(function(t){if(t&&t.trim())run(t);else pasteBox();},function(){pasteBox();});}else pasteBox();}
  window.__tukusiMC={start:start,run:run,parseOut:parseOut,findPrev:findPrev,build:build};
  if(window.__tukusiMC_auto!==false)start();
})();

  }
  setInterval(addBtn,1500); addBtn();
})();

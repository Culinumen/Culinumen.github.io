'use strict';
const {keys,labels,scale,yuan,amount,fmt,status:grade,metrics}=window.FolioScore;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;');
const icon=id=>`<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const option=(v,s,now)=>`<option value="${esc(v)}" ${v===now?'selected':''}>${esc(s)}</option>`;
const button=(doit,html,cls='',label='')=>`<button type="button" data-act="${doit}" class="${cls}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''}>${html}</button>`;
const select=(id,label,html)=>`<label class="select"><select id="${id}" aria-label="${label}">${html}</select>${icon('down')}</label>`;
const rows=Object.entries(FOLIO).sort((a,b)=>a[1].stock.localeCompare(b[1].stock)||b[1].year-a[1].year);
const samples=Object.fromEntries(rows);
const sets={model:samples, rules:Object.fromEntries(rows.map(([id,r])=>[id,{...r,prediction:r.rules}]))};
const titles={model:'模型记录',rules:'规则基线',custom:'导入评测',pdf:'本地 PDF'};
const dev=new Set(['000333','002032','000651','600519','300750']);
const sourceNotes={model:'重放 AI 助手提取的记录，点击指标查看原文。',rules:'离线 Python 规则的实际结果，未提取的字段也计入分母。',pdf:'文字层规则抽取，未提供标准答案。文件仅在本页内存中处理。',custom:'按导入的预测记录评分，缺失报告及字段保留在分母中。'};
const state={mode:'model',id:'D',key:'revenue',inYuan:false,group:'all',filter:'all',find:''};
const changes=new Map();
let renderId=0, timer, tab, localURL;
const all=()=>sets[state.mode];
const get=()=>all()[state.id];
const modeTag=()=>state.mode+'|'+state.id;
const log=(id,key)=>changes.get(state.mode+'|'+id+'|'+key)||[];
const last=(id,k)=>log(id,k).at(-1)?.new;
const raw=(doc,k)=>doc.prediction?.fields?.[k];
const revised=(doc,id,k)=>last(id,k)||raw(doc,k);
const pass=s=>s==='一致';
const flag=s=>`<span class="signal ${pass(s)?'yes':s==='无参考'?'neutral':'no'}" title="${s}">${pass(s)?icon('pass'):s==='无参考'?'·':'!'}<span class="sr">${s}</span></span>`;
const cash=(c,normal=false)=>fmt(normal?amount(c):yuan(c?.value,'元'),normal?2:0);
const value=c=>c?.value==null?'—':esc(cash(c)==='—'?c.value:cash(c))+' '+esc(c.unit||'单位未列');
const pageNo=c=>Number.isInteger(c?.page)&&c.page>0?c.page:'—';
const jump=(t)=>{if(location.hash!=='#'+t)location.hash=t;else draw()};
function toast(msg) {
  clearTimeout(timer);$('#notice').textContent=msg;$('#notice').hidden=false;
  timer=setTimeout(()=>$('#notice').hidden=true,3600);
}
function openModal(name,content,cls='') {
  $('#body').innerHTML=`<div class="dlgHead"><h2 id="dlgTitle">${esc(name)}</h2>${button('close',icon('close'),'square','关闭')}</div>`+content;
  $('#modal').className=cls;
  if(!$('#modal').open) $('#modal').showModal();
}
function switchMode(mode,id=state.id,k=state.key) {
  if(!sets[mode])return;
  Object.assign(state,{mode,id:Object.hasOwn(sets[mode],id)?id:Object.keys(sets[mode])[0],key:k,group:'all',filter:'all',find:''});
  draw();
}
function draw() {
  tab=['scores','method'].includes(location.hash.slice(1))?location.hash.slice(1):'review';
  document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  $('h1').textContent={review:'企业公告智能解析与大模型自动评测系统',scores:'批量评测',method:'从年报到可复核的数字'}[tab];
  $('#lead').textContent={review:'选中一项金额，回到报告原表，核对年度、单位与证据页。',scores:'在同一组参考值上比较提取结果。人工修订不会覆盖初始评分。',method:'了解数据来源、评分规则和本地模型接入方式。'}[tab];
  $('#stamp').textContent=tab==='method'?'METHODOLOGY':state.mode==='pdf'||state.mode==='custom'?'LOCAL':'2024 — 2025';
  $('#tools').hidden=tab==='method';
  const a=Object.entries(all()),name=Object.entries(titles).filter(([v])=>sets[v]).map(([v,t])=>option(v,t,state.mode)).join('');
  const options=a.map(([k,r])=>option(k,r.company+'  '+(r.year||'年度待核对')+' 年报',state.id)).join('');
  $('#tools').innerHTML=`<div class="left">${tab==='review'?`<div class="pick">${select('report','切换年报',options)}${a.length>1?button('prev',icon('prev'),'square','上一份')+button('next',icon('next'),'square','下一份'):''}</div>`:''}
    ${select('mode','结果来源',name)}
    ${state.mode==='model'?button('case',icon('warn')+'查看漏抽案例','link case'):state.mode==='rules'?button('model','返回模型记录','link'):''}</div>
    <div class="right">${button('import',icon('upload')+'导入文件','primary')}${button('export',icon('save')+'导出','outline')}</div>`;
  renderId++;
  if(tab==='review') review();else if(tab==='scores') scores();else method();
}
function review() {
  const {id,key,inYuan,mode}=state,r=get(),ref=r.fields?.[key],c=revised(r,id,key), original=raw(r,key), edit=last(id,key);
  const actual=grade(r,key,edit),before=grade(r,key);
  const total=keys.filter(k=>pass(grade(r,k,last(id,k)))).length;
  const fixes=keys.filter(k=>last(id,k)).length;
  const evidence=ref||original, pg=pageNo(evidence);
  const href=r.url|| (mode==='pdf'?localURL:null);
  const link=href?`<a class="textlink" href="${esc(href)}#page=${pg==='—'?1:pg}" target="_blank" rel="noopener noreferrer">打开 PDF ${icon('arrow')}</a>`:'';
  const table=keys.map((k,i)=>{
    const f=revised(r,id,k),s=grade(r,k,last(id,k));
    return `<button class="entry" data-key="${k}" aria-pressed="${k===key}"><span>${labels[k]}${last(id,k)?'<em>已修订</em>':''}</span>
      <b>${cash(f,inYuan)}${!inYuan&&f?.value!=null?'<small>'+esc(f.unit||'?')+'</small>':''}</b><span class="pg">${pageNo(f)==='—'?'—':'P.'+String(f.page).padStart(2,'0')}</span>${flag(s)}</button>`;
  }).join('');
  const hints={
    '缺失':mode==='rules'&&id==='300274-2024'&&key==='profit'?'原表把金额拆成了两行，规则漏掉了这项利润。放大查看高亮处，点击「修订」补录。':'该字段未提取。核对原文后可补录金额、单位和页码。',
    '报告期错误':'预测年度与报告不符，请核对列头。',
    '页码错误':'金额一致，证据页不符。这里使用从 1 开始的 PDF 物理页。',
    '金额或单位无效':'请检查金额格式和原表计量单位。',
    '金额错误':ref&&yuan(c?.value,ref.unit)===amount(ref)?'原始数值相同，计量单位不符。':'请核对金额正负号、年度和财务指标口径。'
  };
  const source=mode==='pdf'?'本地提取':mode==='rules'?'规则提取':'预测原值';
  $('#view').innerHTML=`<div class="workspace">
    <section class="panel result">
      <div class="panelhead"><h2>${icon('table')}提取结果</h2><div class="segment">${button('unitRaw','原单位',!inYuan?'on':'')}${button('unitYuan','换算为元',inYuan?'on':'')}</div></div>
      <div class="identity"><h3>${esc(r.company)}</h3><span>${esc(r.stock||'')} &nbsp; / &nbsp; ${esc(r.year||'年度待核对')}</span></div>
      <div class="fields"><div class="entry cap"><span>财务指标</span><span>${inYuan?'金额（元）':'原表金额'}</span><span>预测页</span><span>核验</span></div>${table}</div>
      <div class="subtotal"><div>${r.fields?`<strong>${total} / 5</strong> 项一致`:'未导入参考值'}${fixes?'，已修订 '+fixes+' 项':''}</div><a class="textlink" href="#scores">批量评测 ${icon('arrow')}</a></div>
    </section>
    <section class="panel source">
      <div class="panelhead"><h2>${icon('file')}原文证据</h2><div class="inline">${link}${evidence?.box?button('zoom',icon('expand'),'square','放大原文'):''}</div></div>
      <div class="paper" id="paper"><div class="paperHead"><span>主要会计数据</span><span>${pg==='—'?'页码待确认':'PDF 第 '+pg+' 页'}</span></div><div id="excerpt"></div></div>
      <div class="inspect"><div class="inspectHead"><div><strong>${labels[key]}</strong><span class="badge ${pass(actual)?'ok':actual==='无参考'?'off':'bad'}">${actual}</span></div>${button('edit',icon('pen')+'修订','link')}</div>
      <dl>
        <dt>${source}</dt><dd>${original?.value!=null?value(original)+' <small>'+esc(r.prediction?.year||'—')+' 年 / '+(pageNo(original)==='—'?'页码缺失':'第 '+original.page+' 页')+'</small>':'未提取'}</dd>
        <dt>换算为元</dt><dd>${cash(original,true)}${amount(original)!==null?' 元':''}</dd>
        ${ref?`<dt>参考值</dt><dd>${value(ref)} <small>第 ${pg} 页</small></dd>`:''}
        ${edit?`<dt>人工修订</dt><dd>${value(edit)} <small>${edit.year} 年 / 第 ${edit.page} 页</small></dd>`:''}
      </dl>
      ${hints[actual]?'<p class="alert">'+hints[actual]+'</p>':''}
      ${log(id,key).length?`<div class="revision">原始核验 · ${before} ${button('history','查看修订记录','link')}${edit?button('undo','还原','link'):''}</div>`:''}
      </div>
    </section></div>
    <p class="note">${sourceNotes[mode]} ${['model','rules'].includes(mode)?'样本来自巨潮资讯，参考值由 AI 辅助整理，未经独立人工复标。':''}</p>`;
  drawPaper(r,evidence,renderId);
}
function frame(html,box) {
  if(!box)return html;
  const [x,y,w,h]=box;
  return `<div class="frame">${html}<span class="marker" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></span></div>`;
}
async function drawPaper(r,c,job) {
  const el=$('#excerpt');
  if(!c?.box) {
    el.innerHTML='<p class="empty">'+(r.pages?'未定位该字段，请打开 PDF 核对原文。':'导入文件没有附原始 PDF。可在下方核对预测与参考值。')+'</p>';
    return;
  }
  if(state.mode!=='pdf') {
    const [w,h]=r.pages[c.page];
    el.innerHTML=frame(`<img src="evidence/${state.id}-${c.page}.png" width="${w}" height="${h}" alt="${esc(r.company)}年报第 ${c.page} 页表格节选">`,c.box);
    const marker=el.querySelector('.marker');
    el.scrollTop=marker.offsetTop+(marker.offsetHeight-el.clientHeight)/2;
  } else {
    el.textContent='正在读取原文…';
    try {
      const pg=await r.pdf.getPage(c.page);
      const view=pg.getViewport({scale:Math.min(3,1560/pg.getViewport({scale:1}).width)});
      const [x,y,w,h]=c.box, start=Math.max(0,Math.min(y+h/2-14,72));
      const cvs=document.createElement('canvas');
      cvs.width=view.width; cvs.height=view.height*.28;
      await pg.render({canvasContext:cvs.getContext('2d'),viewport:view,transform:[1,0,0,1,0,-start*view.height/100]}).promise;
      if(job!==renderId)return;
      el.innerHTML=frame('<img alt="导入文件的原文节选">',[x,(y-start)/.28,w,h/.28]);
      el.querySelector('img').src=cvs.toDataURL();
    } catch { el.textContent='无法显示原表，请打开 PDF 查看。'; }
  }
}
function cohort(items) {
  return Object.values(items).filter(r=>state.group==='all'||dev.has(r.stock)===(state.group==='dev'));
}
function scores() {
  const fixed=['model','rules'].includes(state.mode);
  const m=metrics(cohort(all()));
  const card=(name,n,total)=>`<div class="measure"><span>${name}</span><div><b>${total?(n/total*100).toFixed(1)+'%':'—'}</b><small>${n} / ${total}</small></div><div class="track"><i style="width:${total?n/total*100:0}%"></i></div></div>`;
  const stats=m.fields?`<div class="summary panel">${card('金额与年度一致',m.money,m.fields)}${card('金额、年度与页码一致',m.both,m.fields)}${card('五项全部一致的年报',m.full,m.docs)}</div>`:'<p class="alert">当前数据没有参考值，暂不计算正确率。可在导入文件时同时选择预测和参考 JSON。</p>';
  const compare=fixed?['model','rules'].map(mode=>{
    const n=metrics(cohort(sets[mode]));
    return `<button data-mode="${mode}" class="bar ${state.mode===mode?'active':''}"><strong>${titles[mode]}</strong><span class="dots">${keys.map(k=>{
      const data=cohort(sets[mode]),count=data.filter(r=>pass(grade(r,k))).length;
      return `<span style="--ratio:${100*count/data.length}%">${count}/${data.length}</span>`}).join('')}</span><b>${n.both}/${n.fields}</b></button>`}).join(''):'';
  $('#view').innerHTML=`<section class="batch">
  ${fixed?`<div class="scope"><h2>样本范围</h2><div class="segment">${[['all','全部 30 份'],['dev','开发组 10 份'],['test','对照组 20 份']].map(([k,l])=>button('scope-'+k,l,state.group===k?'on':'')).join('')}</div></div>`:''}
  ${stats}
  ${fixed?`<section class="panel compare"><div class="panelhead"><h2>各字段核验结果</h2><small>金额、年度、页码均一致</small></div>
  <div class="scroll"><div class="bar cap"><span>提取方式</span><span class="dots">${keys.map(k=>'<span>'+labels[k]+'</span>').join('')}</span><span>总计</span></div>${compare}</div>
  <p class="note">模型记录来自 AI 助手读表，规则基线由 Python 批量生成。两者输入处理方式不同。参考值由 AI 辅助整理，未经独立人工复标。</p></section>`:''}
  <section class="panel matrix"><div class="panelhead"><h2>逐项结果</h2><div class="inline"><input type="search" placeholder="公司或代码" aria-label="搜索公司或代码" id="query" value="${esc(state.find)}">${select('filter','筛选状态',[['all','全部状态'],['error','有异常'],['pass','全部一致'],['edits','有修订记录']].map(([k,l])=>option(k,l,state.filter)).join(''))}</div></div>
  <div class="scroll"><table><thead><tr><th>报告 / 年度</th>${keys.map(k=>'<th>'+labels[k]+'</th>').join('')}<th>一致项</th></tr></thead><tbody id="matrixBody"></tbody></table></div><p class="note" id="count"></p></section></section>`;
  filterTable();
}
function filterTable(){
  let count=0;
  const group=cohort(all());
  $('#matrixBody').innerHTML=Object.entries(all()).map(([id,r])=>{
    if(!group.includes(r)||![id,r.company,r.stock,r.year].join(' ').toLowerCase().includes(state.find.trim().toLowerCase()))return '';
    const ss=keys.map(k=>grade(r,k)),good=ss.filter(pass).length;
    if(state.filter==='pass'&&good!==5||state.filter==='error'&&(!r.fields||good===5)||state.filter==='edits'&&!keys.some(k=>log(id,k).length))return '';
    count++;
    return `<tr><th><button data-jump="${esc(id)}" data-col="${keys[Math.max(0,ss.findIndex(s=>!pass(s)))]}">${esc(r.company)} <small>${esc(r.year)}</small></button></th>${ss.map((s,i)=>`<td><button data-jump="${esc(id)}" data-col="${keys[i]}" aria-label="${esc(r.company)} ${labels[keys[i]]} ${s}">${flag(s)}${!pass(s)?s:''}</button></td>`).join('')}<td>${r.fields?good+'/5':'—'}</td></tr>`
  }).join('')||'<tr><td class="empty" colspan="7">没有符合条件的报告</td></tr>';
  $('#count').textContent='显示 '+count+' 份。点击任一状态查看对应原文。筛选只影响列表，评分以所选样本组为准。';
}
function method() {
  $('#view').innerHTML=`<section class="method">
  <div class="panel guide"><div class="eyebrow">01 &nbsp; / &nbsp; DOCUMENTS</div><h2>分清年报里的三个口径</h2>
    <p>从上市公司年度报告的主要会计数据表提取营业收入、归母净利润、经营活动产生的现金流量净额、总资产与归母净资产。前三项读本年，后两项读本年末，避免误取上年列、扣非利润或营业总收入。</p>
    <p>保留原始单位和从 1 起算的 PDF 物理页。以美的集团 2025 年报为例，营业收入的单位是千元，资产负债数据续在下一页。</p>
    ${button('sample','查看跨页年报 '+icon('arrow'),'link')}</div>
  <div class="panel guide"><div class="eyebrow">02 &nbsp; / &nbsp; EVALUATION</div><h2>每个字段单独计分</h2>
    <p>以参考清单为分母，金额按十进制换算为元，要求数值和年度完全相同。证据校验再要求物理页相同，不对坐标打分。按页高亮仅用作核对。缺失、无效单位、年份、金额及页码错误分别记录。整份通过须五项同时通过。</p>
    <p>开发组包括美的、格力、苏泊尔、贵州茅台、宁德时代。其余 10 家为对照组。同一公司两年归入同一组。分组用于样本检视，不代表外部盲测。</p>
    ${button('case','核对规则漏抽项 '+icon('arrow'),'link')}</div>
  <div class="panel guide"><div class="eyebrow">03 &nbsp; / &nbsp; PROVENANCE</div><h2>数据从哪里来</h2>
    <p>15 家公司 2024 与 2025 年的 30 份公开年报，原文链接见各份报告。A–D 为原有开发样本，其余 26 份由 AI 助手从候选页文本提取，参考值由另一流程读表并交叉核对。均未独立人工复标。结果只描述这批样本。</p>
    <p>切换结果来源可以比较已有模型记录和 Python 规则基线。网页仅重算评分。导入的新 PDF 在浏览器通过 PDF.js 与表格规则处理，未接入云端模型，不支持纯扫描件。</p>
    ${button('json','下载模型记录','link')} &nbsp; ${button('ref','下载参考集','link')}</div>
  <div class="panel guide"><div class="eyebrow">04 &nbsp; / &nbsp; REPRODUCE</div><h2>用自己的模型重跑</h2>
    <p>下载 Python 工具，运行 <code>python folio.py</code> 即可离线重放。批量读取 PDF 可选规则、直接抽取或结构化提示。使用模型时在本地配置兼容接口，候选文本将发送给你选择的服务商。</p>
    <p>每次运行保存预测、逐项差异、耗时和 SQLite 历史。将预测和参考 JSON 导回网页检查，人工修改以单独的修订记录导出。</p>
    <a class="textlink" href="folio-kit.zip" download>下载 Python 工具 ${icon('save')}</a> &nbsp; <a class="textlink" href="https://github.com/Culinumen/Culinumen.github.io/tree/main/projects/folio" target="_blank" rel="noopener">浏览源码 ${icon('arrow')}</a></div>
  </section>`;
}
function editor() {
  const {key,id}=state,r=get(),f=revised(r,id,key),ref=r.fields?.[key];
  openModal('修订'+labels[key],`<p class="info">原始记录和评分保持不变。修订仅保留在本次页面中，请在离开前导出。</p>
  ${ref?`<p class="ref">参考值　${value(ref)} / 第 ${pageNo(ref)} 页 ${button('use','填入参考值','link')}</p>`:''}
  <form id="edit"><div class="pair"><label>原表金额<input name="value" required maxlength="64" value="${esc(f?.value)}" autocomplete="off"></label><label>计量单位<select name="unit">${Object.keys(scale).map(u=>option(u,u,f?.unit||ref?.unit)).join('')}</select></label></div>
  <div class="pair"><label>报告年度<input name="year" type="number" required min="1000" max="9999" value="${esc(f?.year||r.prediction?.year||r.year)}"></label><label>物理页码<input name="page" type="number" required min="1" max="${r.pdf?.numPages||100000}" value="${esc(f?.page||ref?.page)}"></label></div>
  <label>修订说明（可选）<input name="reason" maxlength="140" placeholder="例如，原表以千元为单位"></label>
  <p role="alert" id="error"></p><div class="buttons">${button('close','取消','outline')}<button class="primary">保存修订</button></div></form>`);
  $('#edit').onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target));
    const c={year:+data.year,value:data.value.trim(),unit:data.unit,page:+data.page};
    if(amount(c)==null){$('#error').textContent='请核对金额格式，例如 1,250.00 或（1,250.00）。';return}
    revise(c,data.reason);
  };
}
function revise(c,reason) {
  const {id,key}=state, r=get(),before=revised(r,id,key);
  const history=log(id,key);
  history.push({time:new Date().toISOString(),before:before??null,new:c,reason});
  changes.set(modeTag()+'|'+key,history);
  $('#modal').close();draw();toast(c?'已保存修订，原始评测分数不变。':'已恢复原始值。');
}
function historyView() {
  openModal('修订记录',log(state.id,state.key).map(h=>`<p class="ref">${new Date(h.time).toLocaleString()}<br>${value(h.before)} / 第 ${pageNo(h.before)} 页 → ${h.new?value(h.new)+' / '+h.new.year+' 年 / 第 '+h.new.page+' 页':'恢复原始值'}<br>${esc(h.reason)}</p>`).join(''));
}
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function filePicker() {
  openModal('导入文件',`<form id="files">
    <div class="segment wide">${button('pdfFile','本地 PDF','on')}${button('jsonFile','模型评测 JSON')}</div>
    <div id="fileFields"></div>
    <p class="info">内容仅在当前页面处理。刷新后会清除本地文件和修订。再次导入同一类型将替换该类型的上一次结果。</p>
    <p role="alert" id="error"></p><div class="buttons">${button('close','取消','outline')}<button id="start" class="primary">开始解析</button></div></form>`);
  chooseUpload(true);
}
function chooseUpload(pdf) {
  $('#error').textContent='';
  $('#files [data-act=pdfFile]').classList.toggle('on',pdf);
  $('#files [data-act=jsonFile]').classList.toggle('on',!pdf);
  $('#fileFields').innerHTML=pdf?`<label>含文字层的中文年度报告<input type="file" accept=".pdf,application/pdf" id="pdf" required></label><small>定位前 25 页中的主要会计数据表，支持跨页续表。最大 80 MB。</small>`:
    `<label>模型输出（predictions.json）<input type="file" accept=".json" id="pred" required></label><label>参考答案（可选）<input type="file" accept=".json" id="truth"></label><small>留空时使用全部 30 份内置参考，未提交的报告按缺失计分。若使用其他编号，请同时上传参考文件。</small><p>${button('json','下载预测示例','link')}　${button('ref','下载参考集','link')}</p>`;
  $('#start').textContent=pdf?'开始解析':'开始评测';
  $('#files').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, msg=$('#error');
    form.querySelectorAll('button,input').forEach(b=>b.disabled=true);
    try {
      if(pdf) {
        const file=$('#pdf').files[0];
        if(file.size>80*1024*1024)throw Error('请使用 80 MB 以内的文件。');
        if(location.protocol==='file:')throw Error('请从在线主页或本地 HTTP 服务打开，以便浏览器加载 PDF 解析器。');
        msg.textContent='正在加载本地解析器…';
        const {readReport}=await import('./pdf-reader.mjs');
        const parsed=await readReport(file,s=>msg.textContent=s);
        if(!form.isConnected||!$('#modal').open){await parsed.pdf.destroy();return}
        const id=file.name.replace(/\.pdf$/i,'')||'report';
        if(localURL)URL.revokeObjectURL(localURL);
        if(sets.pdf) Object.values(sets.pdf)[0].pdf.destroy();
        localURL=URL.createObjectURL(file);
        const {fields,year,company,pdf:proxy,pages}=parsed;
        sets.pdf={[id]:{company,year,pdf:proxy,pages,prediction:{year,fields}}};
      } else {
        const read=async file=>{
          if(file.size>5e6)throw Error('请上传 5 MB 以内的 JSON。');
          const obj=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
          if(!isObject(obj)||Object.keys(obj).length>500||!Object.keys(obj).length) throw Error('JSON 应为包含 1–500 份报告的对象。');
          for(const [id,doc] of Object.entries(obj)){
            if(!id.trim()||id.length>120||/[|\x00-\x1F]/.test(id)||!isObject(doc)||!isObject(doc.fields)||[doc.company,doc.year].some(v=>v!=null&&!['number','string'].includes(typeof v)))throw Error('请按示例使用报告编号和 fields 对象。');
            for(const cell of Object.values(doc.fields)){
              if(cell!=null&&(!isObject(cell)||![cell.unit,cell.value,cell.page].every(x=>x==null||['number','string'].includes(typeof x))))throw Error('字段须为 value、unit、page 组成的对象或 null。');
            }
          }
          return obj;
        };
        const pred=await read($('#pred').files[0]), file=$('#truth').files[0], truth=file?await read(file):samples;
        if(!Object.keys(pred).some(id=>Object.hasOwn(truth,id)))throw Error('报告编号与参考集完全不匹配。请导入对应的参考文件。');
        const entries=Object.entries(truth).map(([id,doc])=>{
          const r=Object.hasOwn(samples,id)?samples[id]:null;
          if(!Number.isInteger(doc.year)||doc.year<1000||doc.year>9999||keys.some(k=>amount(doc.fields[k])===null||pageNo(doc.fields[k])==='—'))throw Error(id+' 的参考值需要完整的年度、金额、单位及页码。');
          const matched=r&&r.year===doc.year&&(!doc.company||doc.company===r.company)&&keys.every(k=>amount(r.fields[k])===amount(doc.fields[k])&&r.fields[k].page===doc.fields[k].page);
          const fields=Object.fromEntries(keys.map(k=>{const {value,unit,page}=doc.fields[k];return [k,{value,unit,page}]}));
          return [id,{...(matched?r:{company:String(doc.company||id),year:doc.year,fields}),prediction:Object.hasOwn(pred,id)?pred[id]:{fields:{}}}];
        });
        if(!form.isConnected||!$('#modal').open)return;
        sets.custom=Object.fromEntries(entries);
        const ignored=Object.keys(pred).filter(x=>!Object.hasOwn(truth,x)).length;
        if(ignored)toast('参考集外的 '+ignored+' 份记录未计分。');
      }
      const mode=pdf?'pdf':'custom';
      for(const k of changes.keys())if(k.startsWith(mode+'|'))changes.delete(k);
      $('#modal').close();
      const first=Object.keys(sets[mode])[0];
      switchMode(mode,first,pdf?keys.find(k=>raw(sets[mode][first],k))||'revenue':'revenue');
      jump(pdf?'review':'scores');
    }catch(err){msg.textContent=err instanceof SyntaxError?'JSON 格式不正确。请下载示例核对。':err.message;form.querySelectorAll('button,input').forEach(b=>b.disabled=false)}
  };
}
function download(filename,content,type='application/json') {
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([type==='application/json'?JSON.stringify(content,null,2):content],{type}));
  a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function cleanCell(c) {
  if(!c)return null;
  const {value,unit,page}=c;return {value,unit,page};
}
function pack(data,ref=false) {
  return Object.fromEntries(Object.entries(data).map(([id,r])=>{
    const d=ref?r:r.prediction;
    return [id,{...(ref?{company:r.company,url:r.url}:{}),year:d?.year,fields:Object.fromEntries(keys.map(k=>[k,cleanCell(d?.fields?.[k])]))}];
  }));
}
function exportsPanel() {
  openModal('导出'+titles[state.mode],`<p class="info">当前来源共 ${Object.keys(all()).length} 份。完整明细包含原值、参考、评分及修订，保留所有未筛选记录。</p>
  <div class="exports">${button('csv','完整明细 CSV '+icon('save'),'primary')}${button('single','当前年报 CSV '+icon('save'),'outline')}${button('pack','原始预测 JSON '+icon('save'),'outline')}${button('logs','修订历史 JSON '+icon('save'),'outline')}</div>`);
}
function csv(single) {
  const lines=[['报告编号','公司','报告年度','字段','预测年度','原始金额','单位','折算元','预测页','参考金额（元）','参考页','原始核验','修订后金额（元）','修订页','修订年度','修订后核验','修订次数','来源']];
  for(const [id,r] of Object.entries(all())) {
    if(single&&id!==state.id)continue;
    for(const k of keys) {
      const c=raw(r,k),t=r.fields?.[k],e=last(id,k);
      lines.push([id,r.company,r.year,labels[k],r.prediction?.year,c?.value,c?.unit,amount(c),c?.page,amount(t),t?.page,grade(r,k),amount(e),e?.page,e?.year,e?grade(r,k,e):'',log(id,k).length,r.url]);
    }
  }
  const quote=x=>{
    const s=String(x??'');
    return '"'+(/^[\s]*[+@=\-]/.test(s)&&yuan(s,'元')==null?"'":'')+s.replaceAll('"','""')+'"';
  };
  download('folio-'+state.mode+(single?'-report':'')+'.csv','\ufeff'+lines.map(l=>l.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function action(a) {
  const ids=Object.keys(all());
  if(a.startsWith('scope-')){state.group=a.slice(6);scores();return}
  switch(a){
    case 'prev': case 'next':state.id=ids[(ids.indexOf(state.id)+(a==='prev'?-1:1)+ids.length)%ids.length];draw();break;
    case 'unitRaw':case 'unitYuan':state.inYuan=a==='unitYuan';review();break;
    case 'case':switchMode('rules','300274-2024','profit');jump('review');scrollTo(0,0);break;
    case 'sample':switchMode('model','D','assets');jump('review');break;
    case 'model':switchMode('model');break;
    case 'close':$('#modal').close();break;
    case 'import':filePicker();break;
    case 'pdfFile':case 'jsonFile':chooseUpload(a==='pdfFile');break;
    case 'export':exportsPanel();break;
    case 'csv':case 'single':csv(a==='single');$('#modal').close();break;
    case 'json':download('predictions.json',pack(samples));break;
    case 'ref':download('reference.json',pack(samples,true));break;
    case 'pack':download('predictions.json',pack(all()));break;
    case 'logs':download('revisions.json',Array.from(changes).filter(([id])=>id.startsWith(state.mode+'|')).map(([id,events])=>{const [source,report,field]=id.split('|');return {source,report,field,events}}));break;
    case 'edit':editor();break;
    case 'history':historyView();break;
    case 'undo':revise(null,'还原');break;
    case 'use':{const r=get(),c=r.fields[state.key]; for(const [k,v] of Object.entries({...cleanCell(c),year:r.year}))$('#edit').elements[k].value=v;break}
    case 'zoom':openModal('原文放大 · '+get().company+' / '+labels[state.key],'<div class="zoomPaper">'+$('#excerpt').innerHTML+'</div>','zoom');$('.zoomPaper .marker')?.scrollIntoView({block:'center',inline:'center'});break;
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.act)action(d.act);
  if(d.key){state.key=d.key;renderId++;review();$('.entry[data-key="'+state.key+'"]').focus({preventScroll:true});if(innerWidth<=840) $('.source').scrollIntoView({block:'nearest'})}
  if(d.mode){state.mode=d.mode;draw()}
  if(d.jump){state.id=d.jump;state.key=d.col;jump('review')}
});
document.addEventListener('change',e=>{
  const {id,value:v}=e.target;
  if(id==='mode') switchMode(v);
  if(id==='report'){state.id=v;draw()}
  if(id==='filter'){state.filter=v;filterTable()}
});
document.addEventListener('input',e=>{if(e.target.id==='query'){state.find=e.target.value;filterTable()}});
function route(){
  if(location.hash==='#case'){
    Object.assign(state,{mode:'rules',id:'300274-2024',key:'profit',group:'all',filter:'all',find:''});
    history.replaceState(null,'','#review');
  }
  draw();
  scrollTo(0,0);
}
addEventListener('hashchange',route);
route();


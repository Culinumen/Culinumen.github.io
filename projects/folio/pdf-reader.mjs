// PDF.js 6.5.438, Apache-2.0. All document data stays in the browser.
import { getDocument, GlobalWorkerOptions } from './vendor/pdf.min.mjs';
GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

const LABELS = {
  revenue: /^(?:其中:)?营业收入$/,
  profit: /^归属于(?:上市公司|母公司|公司)股东的?净利润$/,
  cashflow: /^经营活动产生的现金流量净额$/,
  assets: /^(?:总资产|资产总计|资产总额)$/,
  equity: /^归属于(?:上市公司|母公司|公司)股东的?(?:净资产|所有者权益)$/
};
const units = /(?:单位:|\()(?:人民币)?(千元|万元|亿元|元)\)?/;
const amount = /^(?:[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\))$/;
const clean = str => str.normalize('NFKC').replace(/\s/g, '').replace(/−/g, '-');

// Fonts sometimes change in the middle of a cell, splitting a year or sign.
function tableCells(items, view, length) {
  const cells = [];
  let offset = 0;
  for (const item of items) {
    const s = clean(item.str);
    if (!s) continue;
    offset += s.length;
    if (offset > length) break;
    const [x,y] = view.convertToViewportPoint(item.transform[4],item.transform[5]);
    const prev = cells.at(-1);
    if (prev && Math.abs(y-prev.y)<1 && Math.abs(x-prev.x-prev.w)<2 &&
        /^[\d.,()+-]+$/.test(prev.s) && /^[\d.,()+-]+$/.test(s)) {
      prev.s += s;
      prev.str += item.str.trim();
      prev.w = x + item.width - prev.x;
    } else if (prev && Math.abs(x-prev.x)<1 && y>prev.y && y-prev.y<item.height*1.6 &&
        prev.s.includes(',') && /^(?:\.\d{2}|\d{1,3}(?:\.\d{2})?)$/.test(s) &&
        amount.test(prev.s+s)) {
      // Very narrow columns can wrap a single amount onto a second line.
      prev.s += s;
      prev.str += item.str.trim();
      prev.w = Math.max(prev.w,item.width);
      prev.extra = y-prev.y;
      prev.y = (prev.y+y)/2;
    } else {
      cells.push({x,y,w:item.width,h:item.height,s,str:item.str.trim()});
    }
  }
  return cells;
}

function saveField(state, label, record) {
  const key = Object.keys(LABELS).find(k => LABELS[k].test(label.replace(units,'')));
  const unit = label.match(units)?.[1] || state.unit;
  if (key && !state.fields[key] && unit) {
    state.fields[key] = {...record,unit,excerpt:label+'  '+record.excerpt};
  }
}

function readTable(cells, {width, height}, page, state) {
  if (state.pending) {
    // The amount is on the previous page. Confirm its label on this page.
    const {label,record,left} = state.pending;
    const suffix = cells.find(c => c.y<height*.2 && c.x<left && /^(资产|利润)/.test(c.s));
    if (suffix) saveField(state,label+suffix.s,record);
    delete state.pending;
  }
  // A year and its comparative on the same line identify the column. Ignore
  // isolated dates, and never substitute the previous year for an empty cell.
  const headers = [];
  for (const item of cells) {
    if (!/^(?:19|20)\d\d(?:年(?:度|末)?)?$/.test(item.s)) continue;
    const year = Number(item.s.slice(0,4));
    if (state.year && year !== state.year) continue;
    const prev = cells.find(c => c.x > item.x + width * .055 && Math.abs(c.y-item.y) <= item.h &&
      c.s.startsWith(String(year-1)) && /^(\d{4})(年[度末]?)?$/.test(c.s));
    if (prev) {
      state.year ||= year;
      // A restated comparison spans two columns, use its first subheading.
      const adjusted = cells.find(c => c.s==='调整前' && c.x>item.x && c.x<prev.x &&
        c.y>item.y && c.y-item.y<item.h*3);
      const suffix = adjusted && cells.find(c => /^年[度末]?$/.test(c.s) &&
        Math.abs(c.y-item.y)<1 && Math.abs(c.x-item.x-item.w)<4);
      const x = (item.x + (suffix ? suffix.x+suffix.w : item.x+item.w))/2;
      headers.push({y:item.y, x, gap:adjusted ? adjusted.x+adjusted.w/2-x : prev.x-item.x});
    }
  }
  headers.sort((a,b) => a.y-b.y);
  if (state.last) headers.unshift({...state.last, y:0});
  for (const [i,head] of headers.entries()) {
    const start = head.y, end = headers[i+1]?.y ?? height;
    const left = head.x - head.gap*.5;
    const right = head.x + head.gap*.55;
    const body = cells.filter(c => c.y > start + 3 && c.y < end - 3);
    // Use both numeric columns to find row boundaries even if one is blank.
    const rows = body.filter(c => c.x+c.w/2 > left && c.x+c.w/2 < right+head.gap && amount.test(c.s));
    for (const num of rows) {
      if (num.x+num.w/2 >= right) continue;
      const neighbors = rows.filter(c => Math.abs(num.y-c.y)>3).map(c => (num.y+c.y)/2);
      const above = Math.max(start, num.y-2*num.h, ...neighbors.filter(y => y < num.y));
      const below = Math.min(end, num.y+2*num.h, ...neighbors.filter(y => y > num.y));
      const label = body.filter(c => c.y>above && c.y<below && c.x+c.w/2<left)
        .map(c => c.s).join('');
      const extra = num.extra || 0;
      const box = [(num.x-2)*100/width, (num.y-num.h-extra/2)*100/height,
        (num.w+4)*100/width, (num.h*1.35+extra)*100/height].map(v => +v.toFixed(3));
      const excerpt = body.filter(c => c.x+c.w/2>=left && Math.abs(c.y-num.y)<3)
        .map(c => c.str).join('  ');
      const record = {value:num.s,page,excerpt,box};
      if (num.y>height*.8 && /^归属于.+股东的?净$/.test(label)) {
        state.pending = {label,record,left};
      } else saveField(state,label,record);
    }
    state.last = head;
  }
}

export async function readReport(file, onProgress = () => {}) {
  onProgress('正在读取 PDF 文字层');
  const task = getDocument({data:await file.arrayBuffer(), isEvalSupported:false, enableXfa:false});
  try {
    const pdf = await task.promise;
    const limit = Math.min(pdf.numPages, 25);
    const state = {fields:{}}, pages = [];
    let company, first;
    for (let page=1; page<=Math.min(pdf.numPages,first ? first+2 : limit); page++) {
      onProgress('正在定位主要会计数据表，第 '+page+' 页');
      const pg = await pdf.getPage(page);
      const {items} = await pg.getTextContent();
      const text = items.map(t => t.str + (t.hasEOL ? '\n' : ' ')).join('').trim();
      const compact = clean(text);
      if (page<=3 || !company) {
        company ||= compact.match(/([\u3400-\u9fffA-Za-z()·]{2,35}有限公司)(?=20\d\d年|$)/)?.[1];
        const report = compact.match(/(20\d\d)年?年度报告/);
        if (report) state.year ||= Number(report[1]);
      }
      if (!first) {
        if (!/主要会计数据(?:和|及|与)?(?:主要)?财务指标|主要会计数据.*营业收入/.test(compact) ||
          compact.includes('目录') || compact.includes('......')) continue;
        first = page;
      }
      pages.push({page,text});
      const tableText = compact.split(/(?:[一二三四五六七八九十]+、)?(?:境内外会计准则|分季度主要财务指标)/)[0];
      const currency = tableText.match(/单位:(?:人民币)?(千元|万元|亿元|元)/);
      if (currency) state.unit = currency[1];
      const view = pg.getViewport({scale:1});
      readTable(tableCells(items,view,tableText.length),view,page,state);
      if (Object.keys(state.fields).length===5 || tableText.length < compact.length) break;
    }
    if (!Object.keys(state.fields).length) throw new Error('未能定位可读取的年度数据表。请选择含文字层、列明金额单位的中文年报，扫描件需先做 OCR。');
    pdf.destroy = () => task.destroy();
    return {year:state.year, company:company || file.name.replace(/\.pdf$/i,''), fields:state.fields,pages,pdf};
  } catch (error) {
    await task.destroy();
    if (error.name==='PasswordException') throw new Error('文件受密码保护，请先解锁 PDF。');
    if (error.name==='InvalidPDFException') throw new Error('文件损坏或格式错误，请选择有效 PDF。');
    throw error;
  }
}


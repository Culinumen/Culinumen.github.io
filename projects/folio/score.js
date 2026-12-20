/* Keep monetary values as decimal strings, including long Excel-style inputs. */
window.FolioScore = (() => {
  const labels = {revenue:'营业收入', profit:'归母净利润', cashflow:'经营现金流净额', assets:'总资产', equity:'归母净资产'};
  const keys = Object.keys(labels);
  const scale = {元:0, 千元:3, 万元:4, 亿元:8};
  function yuan(v,u) {
    if (typeof u!=='string' || !Object.hasOwn(scale,u) || !['string','number'].includes(typeof v)) return null;
    let s = String(v).trim().replaceAll('，',',').replaceAll('−','-').replace(/^[（(](.+)[）)]$/,'-$1');
    if (s.length>64 || !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return null;
    const [a,b=''] = s.replace(/[+,-]/g,'').split('.');
    const t = scale[u], i=(a+b.padEnd(t,'0').slice(0,t)).replace(/^0+(?=\d)/,''), f=b.slice(t).replace(/0+$/,'');
    return (s.startsWith('-')&&(i!=='0'||f)?'-':'')+i+(f?'.'+f:'');
  }
  const amount = c => yuan(c?.value,c?.unit);
  function fmt(n,min=0) {
    if (n==null) return '—';
    let [i,d='']=n.split('.');
    d=d.padEnd(min,'0');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(d?'.'+d:'');
  }
  function status(doc,field,cell) {
    const ref=doc.fields?.[field], c=cell??doc.prediction?.fields?.[field];
    if (!ref) return '无参考';
    if (c==null || (typeof c==='object' && (c.value==null || c.value===''))) return '缺失';
    if ((cell?cell.year:doc.prediction?.year)!==doc.year) return '报告期错误';
    if (amount(c)==null) return '金额或单位无效';
    if (amount(c)!==amount(ref)) return '金额错误';
    if (c.page!==ref.page) return '页码错误';
    return '一致';
  }
  function metrics(docs) {
    const count={docs:0,fields:0,money:0,both:0,full:0};
    for(const doc of docs) {
      if(!doc.fields) continue;
      count.docs++;
      const states=keys.map(k=>status(doc,k));
      count.fields+=states.length;
      count.money+=states.filter(s=>s==='一致'||s==='页码错误').length;
      count.both+=states.filter(s=>s==='一致').length;
      if(states.every(s=>s==='一致')) count.full++;
    }
    return count;
  }
  return {labels,keys,scale,yuan,amount,fmt,status,metrics};
})();

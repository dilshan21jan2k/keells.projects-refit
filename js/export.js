/* MOONSHOT — Timeline export (Excel + PDF, both with a coloured Gantt)
   window.exportOutletTimeline(outletId, 'excel'|'pdf')
   window.chooseExportFormat()  -> Promise<'excel'|'pdf'|null>           */
import { getOutlet, getOutletTasks } from './db.js';
import { TASK_TYPES } from './constants.js';

/* ---------- CDN loaders ---------- */
let exP=null, pdfP=null;
function loadExcelJS(){ if(window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if(!exP) exP=new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload=()=>res(window.ExcelJS); s.onerror=()=>rej(new Error('Could not load the Excel library.')); document.head.appendChild(s); }); return exP; }
function loadJsPDF(){ if(window.jspdf&&window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if(!pdfP) pdfP=new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload=()=>res(window.jspdf.jsPDF); s.onerror=()=>rej(new Error('Could not load the PDF library.')); document.head.appendChild(s); }); return pdfP; }

/* ---------- shared helpers ---------- */
const plain = h => { const d=document.createElement('div'); d.innerHTML=h||''; return (d.textContent||'').replace(/\s+/g,' ').trim(); };
const parse = d => { if(!d) return null; const x=new Date(d); return isNaN(x)?null:x; };
const dayDiff = (a,b)=>Math.round((b-a)/86400000);
const fmtD = d => { const x=parse(d); return x?x.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):''; };
const monthYear = d => d.toLocaleDateString('en-GB',{month:'short',year:'numeric'});
/* "Exported on: Saturday, 6th Jun 2026, 21:05" */
const ordinal = n => { const v=n%100; return n + (['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th'); };
const exportedStr = () => { const d=new Date();
  const wd=d.toLocaleDateString('en-GB',{weekday:'long'});
  const mon=d.toLocaleDateString('en-GB',{month:'short'});
  const hh=String(d.getHours()).padStart(2,'0'), mm=String(d.getMinutes()).padStart(2,'0');
  return `Exported on: ${wd}, ${ordinal(d.getDate())} ${mon} ${d.getFullYear()}, ${hh}:${mm}`; };

/* weekday helpers (week starts Sunday for the labels) */
const DOW1 = ['S','M','T','W','T','F','S'];
const DOW2 = ['Su','Mo','Tu','We','Th','Fr','Sa'];
const isWeekend = d => d.getDay()===0 || d.getDay()===6;

/* Canonical status set — normalises any legacy wording ("Hold", "Upcoming",
   "Done", "Ongoing"…) onto the three statuses the app actually uses today. */
function normStatus(s){
  s = (s||'').toString().trim();
  if (s==='Completed' || s==='In Progress' || s==='On Hold') return s;
  if (/^on\s*hold$|^hold$/i.test(s)) return 'On Hold';
  if (/^in\s*progress$|^ongoing$|^in-progress$/i.test(s)) return 'In Progress';
  if (/^completed?$|^done$|^complete$/i.test(s)) return 'Completed';
  return '';                       // unknown / blank -> resolved by effectiveStatus()
}
/* Effective status for export:
   - explicit canonical status wins
   - otherwise the task is shown as "Scheduled" by default */
function effectiveStatus(t){
  const n = normStatus(t.status);
  return n || 'Scheduled';
}
const statusLabel = st => st || '';   // blank stays blank

/* ---------- colour palettes (canonical statuses only) ---------- */
/* PDF (rgb arrays) */
const RGB = {
  greyHead:[237,240,238], greyLine:[221,226,222], greyBand:[244,246,245],
  txt:[45,55,50], txtMute:[108,119,113], brand:[9,82,63],
  wkFill:[250,226,226], wkTxt:[178,74,64],
};
const PILL_BG = { 'Completed':[223,241,221],'In Progress':[222,236,255],'On Hold':[251,235,209],'Upcoming':[226,232,240],'Scheduled':[230,233,231],'':[237,240,238] };
const PILL_TX = { 'Completed':[30,125,50],'In Progress':[21,101,192],'On Hold':[183,121,31],'Upcoming':[71,85,105],'Scheduled':[83,86,84],'':[108,119,113] };
const BAR_RGB = { 'Completed':[63,163,77],'In Progress':[59,130,246],'On Hold':[224,161,0],'Upcoming':[148,163,184],'Scheduled':[184,192,187],'':[197,205,199] };

/* Excel (argb strings) */
const XL = {
  greyHead:'FFEDF0EE', greyLine:'FFDDE2DE', greyBand:'FFF4F6F5', white:'FFFFFFFF',
  txt:'FF2D3732', txtMute:'FF6C7771', wkFill:'FFFAE2E2', wkTxt:'FFB24A40',
};
const XL_PILL_BG = { 'Completed':'FFDFF1DD','In Progress':'FFDEECFF','On Hold':'FFFBEBD1','Upcoming':'FFE2E8F0','Scheduled':'FFE6E9E7','':'FFEDF0EE' };
const XL_PILL_TX = { 'Completed':'FF1E7D32','In Progress':'FF1565C0','On Hold':'FFB7791F','Upcoming':'FF475569','Scheduled':'FF535654','':'FF6C7771' };
const XL_BAR     = { 'Completed':'FF3FA34D','In Progress':'FF3B82F6','On Hold':'FFE0A100','Upcoming':'FF94A3B8','Scheduled':'FFB8C0BB','':'FFC5CDC7' };

async function getData(outletId){
  const [outlet, tasks] = await Promise.all([getOutlet(outletId), getOutletTasks(outletId)]);
  const name = outlet?.name || 'Outlet';
  const code = outlet?.code || '';
  const sorted = tasks.filter(t=>parse(t.startDate)).sort((a,b)=>(a.startDate||'').localeCompare(b.startDate||''));
  let min=null,max=null;
  sorted.forEach(t=>{ const s=parse(t.startDate), e=parse(t.endDate)||s; if(!min||s<min)min=s; if(!max||e>max)max=e; });
  if(min){ min=new Date(min); min.setDate(min.getDate()-1); max=new Date(max); max.setDate(max.getDate()+1); }
  const totalDays = min ? Math.max(dayDiff(min,max)+1,7) : 0;
  const title = `Moonshot Critical Path - ${name}${code?` ${code}`:''}`;
  const fileBase = title.replace(/[\\/:*?"<>|]/g,'').trim();
  return { outlet, name, code, sorted, min, totalDays, title, fileBase };
}

function download(blob, filename){
  const url=URL.createObjectURL(blob); const a=document.createElement('a');
  a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}

/* ============================== EXCEL ============================== */
async function exportExcel(outletId){
  const ExcelJS = await loadExcelJS();
  const { sorted, min, totalDays, title, fileBase } = await getData(outletId);
  const wb = new ExcelJS.Workbook(); wb.creator='Project Moonshot';
  const ws = wb.addWorksheet('Critical Path', { views:[{ state:'frozen', xSplit:7, ySplit:6 }] });

  const LEFT = ['#','Start Date','End Date','Task Description','Responsible','Department','Status'];
  ws.columns = [{width:5},{width:13},{width:13},{width:46},{width:20},{width:16},{width:13},
                ...Array.from({length:totalDays},()=>({width:3.4}))];

  const thin = { style:'thin', color:{argb:XL.greyLine} };
  const border = { top:thin, left:thin, bottom:thin, right:thin };

  /* Row 1 — title */
  ws.mergeCells(1,1,1,7);
  const tc=ws.getCell(1,1); tc.value=title;
  tc.font={bold:true,size:14,color:{argb:'FF09523F'}}; tc.alignment={vertical:'middle'}; ws.getRow(1).height=24;
  /* Row 2 — exported on (with weekday name) */
  ws.mergeCells(2,1,2,7);
  const ec=ws.getCell(2,1); ec.value=exportedStr();
  ec.font={italic:true,size:10,color:{argb:XL.txtMute}}; ws.getRow(2).height=16;
  ws.getRow(3).height=4;

  /* Left headers merged across the 3 header sub-rows (4..6) */
  LEFT.forEach((h,idx)=>{
    ws.mergeCells(4,idx+1,6,idx+1);
    const c=ws.getCell(4,idx+1); c.value=h;
    c.fill={type:'pattern',pattern:'solid',fgColor:{argb:XL.greyHead}};
    c.font={bold:true,size:10,color:{argb:XL.txt}};
    c.alignment={vertical:'middle',horizontal:'center',wrapText:true};
    c.border=border;
  });

  /* Row 4 — month + year band over the day columns */
  if(totalDays){
    let i=0;
    while(i<totalDays){
      const d0=new Date(min); d0.setDate(d0.getDate()+i);
      let j=i; while(j<totalDays){ const dj=new Date(min); dj.setDate(dj.getDate()+j); if(dj.getMonth()!==d0.getMonth()||dj.getFullYear()!==d0.getFullYear()) break; j++; }
      ws.mergeCells(4,8+i,4,8+j-1);
      const mc=ws.getCell(4,8+i); mc.value=monthYear(d0);
      mc.fill={type:'pattern',pattern:'solid',fgColor:{argb:XL.greyHead}};
      mc.font={bold:true,size:9,color:{argb:XL.txtMute}};
      mc.alignment={horizontal:'left',vertical:'middle'};
      mc.border=border;
      i=j;
    }
  }
  ws.getRow(4).height=15;

  /* Row 5 — weekday letters ; Row 6 — day numbers (weekend = red, only here) */
  const r5=ws.getRow(5), r6=ws.getRow(6);
  for(let i=0;i<totalDays;i++){
    const d=new Date(min); d.setDate(d.getDate()+i); const wknd=isWeekend(d);
    const wc=r5.getCell(8+i); wc.value=DOW2[d.getDay()];
    wc.fill={type:'pattern',pattern:'solid',fgColor:{argb:XL.greyHead}};
    wc.font={bold:true,size:8,color:{argb:wknd?XL.wkTxt:XL.txtMute}};
    wc.alignment={horizontal:'center',vertical:'middle'}; wc.border=border;
    const dc=r6.getCell(8+i); dc.value=d.getDate();
    dc.fill={type:'pattern',pattern:'solid',fgColor:{argb:wknd?XL.wkFill:XL.greyHead}};
    dc.font={bold:true,size:8,color:{argb:wknd?XL.wkTxt:XL.txt}};
    dc.alignment={horizontal:'center',vertical:'middle'}; dc.border=border;
  }
  r5.height=13; r6.height=15;

  /* Data rows */
  sorted.forEach((t,ri)=>{
    const r=ws.getRow(7+ri); r.height=24;
    const st=effectiveStatus(t);
    const vals=[ri+1,fmtD(t.startDate),fmtD(t.endDate),plain(t.name),t.responsible||'',t.department||'',statusLabel(st)];
    vals.forEach((v,idx)=>{
      const c=r.getCell(idx+1); c.value=v;
      c.alignment = idx===3
        ? {vertical:'middle',horizontal:'left',wrapText:true}
        : {vertical:'middle',horizontal:'center'};
      c.border=border;
      c.font={size:10,color:{argb:XL.txt}};
      if(st==='Completed' && idx<6) c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEAF6E7'}};   /* light-green completed row */
    });
    /* status as a coloured "pill" filling the cell (blank status -> left empty) */
    const sc=r.getCell(7);
    if(st){
      sc.fill={type:'pattern',pattern:'solid',fgColor:{argb:XL_PILL_BG[st]}};
      sc.font={bold:true,size:10,color:{argb:XL_PILL_TX[st]}};
    }
    sc.alignment={vertical:'middle',horizontal:'center'};
    /* gantt cells — bar fills the entire cell; weekends stay neutral (no red in body) */
    const s=parse(t.startDate), e=parse(t.endDate)||s; const si=dayDiff(min,s), span=dayDiff(s,e)+1;
    for(let k=0;k<totalDays;k++){
      const c=r.getCell(8+k); c.border=border;
      if(st && k>=si && k<si+span) c.fill={type:'pattern',pattern:'solid',fgColor:{argb:XL_BAR[st]}};
    }
  });
  if(!sorted.length) ws.getCell(7,1).value='No tasks in this timeline.';

  const buf=await wb.xlsx.writeBuffer();
  download(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `${fileBase}.xlsx`);
}

/* ============================== PDF (A3 landscape) ============================== */
async function exportPDF(outletId){
  const jsPDF = await loadJsPDF();
  const { sorted, min, totalDays, title, fileBase } = await getData(outletId);
  const doc = new jsPDF({ orientation:'landscape', unit:'mm', format:'a3' });
  const PW=420, PH=297, M=10;

  const cols=[['#',10],['Start Date',22],['End Date',22],['Task Description',72],['Responsible',32],['Department',26],['Status',26]];
  const leftW=cols.reduce((s,c)=>s+c[1],0);
  const gx=M+leftW, gw=PW-M-gx;
  const dayW=totalDays?Math.max(gw/totalDays,0.8):0;
  const colX=[]; { let x=M; cols.forEach(c=>{ colX.push(x); x+=c[1]; }); colX.push(gx); }

  const headTop=M+14, monthH=5, dayH=7, headH=monthH+dayH, bodyTop=headTop+headH;
  const rowH=7;
  const rowsPerPage=Math.max(1, Math.floor((PH-M-bodyTop)/rowH));

  const setFill = a => doc.setFillColor(a[0],a[1],a[2]);
  const setText = a => doc.setTextColor(a[0],a[1],a[2]);
  const setDraw = a => doc.setDrawColor(a[0],a[1],a[2]);

  function gridLines(nRows){
    const bodyBottom = bodyTop + nRows*rowH;
    setDraw(RGB.greyLine); doc.setLineWidth(0.1);
    /* left column verticals (full header+body) */
    colX.forEach(x => doc.line(x, headTop, x, bodyBottom));
    /* day verticals (day band + body only) */
    for(let i=0;i<=totalDays;i++){ const x=gx+i*dayW; doc.line(x, headTop+monthH, x, bodyBottom); }
    /* month-band separators */
    if(totalDays){
      let i=0; while(i<totalDays){ const d0=new Date(min); d0.setDate(d0.getDate()+i);
        let j=i; while(j<totalDays){ const dj=new Date(min); dj.setDate(dj.getDate()+j); if(dj.getMonth()!==d0.getMonth()||dj.getFullYear()!==d0.getFullYear()) break; j++; }
        doc.line(gx+i*dayW, headTop, gx+i*dayW, headTop+monthH); i=j; }
    }
    /* horizontals: top + header/body divider span full width; the month|day
       divider is drawn ONLY across the Gantt so the left headers read as one merged cell */
    const fullRight=gx+totalDays*dayW;
    [headTop, bodyTop].forEach(y => doc.line(M, y, fullRight, y));
    doc.line(gx, headTop+monthH, fullRight, headTop+monthH);
    for(let r=0;r<=nRows;r++){ const y=bodyTop+r*rowH; doc.line(M, y, fullRight, y); }
  }
  function roundClip(x,y,w,h,r){ doc.saveGraphicsState(); doc.roundedRect(x,y,w,h,r,r,null); doc.clip(); doc.discardPath(); }

  function titleBlock(){
    /* title + subtitle — drawn OUTSIDE the rounded clip (they sit above the table) */
    doc.setFont('helvetica','bold'); doc.setFontSize(15); setText(RGB.brand);
    doc.text(title, M, M+5);
    doc.setFont('helvetica','italic'); doc.setFontSize(9); setText(RGB.txtMute);
    doc.text(exportedStr(), M, M+10.5);
  }
  function header(){
    /* ---- fills ---- */
    /* left header band */
    setFill(RGB.greyHead); doc.rect(M, headTop, leftW, headH, 'F');
    /* gantt month band (grey) */
    setFill(RGB.greyHead); doc.rect(gx, headTop, totalDays*dayW, monthH, 'F');
    /* gantt day band cells: weekend red, weekday grey (date cell only) */
    for(let i=0;i<totalDays;i++){ const d=new Date(min); d.setDate(d.getDate()+i);
      setFill(isWeekend(d)?RGB.wkFill:RGB.greyHead); doc.rect(gx+i*dayW, headTop+monthH, dayW, dayH, 'F'); }
  }

  function headerText(){
    /* left column titles — centred + middled */
    doc.setFont('helvetica','bold'); doc.setFontSize(8.5); setText(RGB.txt);
    cols.forEach((c,ci)=>{ doc.text(c[0], colX[ci]+c[1]/2, headTop+headH/2+1.4, {align:'center'}); });
    /* month + year labels — centred in each segment; skipped when the segment
       is too narrow to hold the label (avoids overlap on 1-day edge padding) */
    doc.setFontSize(8); setText(RGB.txtMute);
    if(totalDays){
      let i=0; while(i<totalDays){ const d0=new Date(min); d0.setDate(d0.getDate()+i);
        let j=i; while(j<totalDays){ const dj=new Date(min); dj.setDate(dj.getDate()+j); if(dj.getMonth()!==d0.getMonth()||dj.getFullYear()!==d0.getFullYear()) break; j++; }
        const label=monthYear(d0), segW=(j-i)*dayW;
        /* anchored to the START of the month (left), not centred; skipped if too narrow */
        if(segW >= doc.getTextWidth(label)+2) doc.text(label, gx+i*dayW+1.6, headTop+monthH/2, {align:'left', baseline:'middle'});
        i=j; }
    }
    /* weekday letter + day number, centred */
    for(let i=0;i<totalDays;i++){ const d=new Date(min); d.setDate(d.getDate()+i); const wknd=isWeekend(d);
      const cx=gx+i*dayW+dayW/2; setText(wknd?RGB.wkTxt:RGB.txtMute);
      if(dayW>=2.2){ doc.setFontSize(5.4); doc.text(DOW1[d.getDay()], cx, headTop+monthH+2.6, {align:'center'}); }
      setText(wknd?RGB.wkTxt:RGB.txt);
      if(dayW>=1.7){ doc.setFontSize(6); doc.text(String(d.getDate()), cx, headTop+monthH+dayH-1.4, {align:'center'}); }
    }
  }

  function renderPage(pageTasks, baseIdx=0){
    const nRows=pageTasks.length;
    const fullRight=gx+totalDays*dayW;
    const tblX=M, tblY=headTop, tblW=fullRight-M, tblH=(bodyTop+nRows*rowH)-headTop, R=2.4;

    /* fills + grid clipped to a rounded rectangle (rounds the 4 outer corners) */
    titleBlock();
    roundClip(tblX,tblY,tblW,tblH,R);
    header();
    pageTasks.forEach((t,ri)=>{
      const y=bodyTop+ri*rowH; const st=effectiveStatus(t);
      if(st==='Completed'){ setFill([234,246,231]); doc.rect(M, y, colX[6]-M, rowH, 'F'); }   /* light-green completed row, status column excluded */
      const s=parse(t.startDate), e=parse(t.endDate)||s; const si=dayDiff(min,s), span=dayDiff(s,e)+1;
      if(st){ setFill(BAR_RGB[st]);
        for(let k=si;k<si+span;k++){ if(k>=0&&k<totalDays) doc.rect(gx+k*dayW, y+0.35, dayW, rowH-0.7, 'F'); } }
      /* status pill — perfect pill (radius = half height), centred in the cell; blank status -> no pill */
      if(st){ const sc=colX[6], sw=cols[6][1], ph=rowH-2.8, py=y+(rowH-ph)/2; setFill(PILL_BG[st]);
        doc.roundedRect(sc+2.5, py, sw-5, ph, ph/2, ph/2, 'F'); }
    });
    gridLines(nRows);
    doc.restoreGraphicsState();

    /* clean rounded outer border on top */
    setDraw(RGB.greyLine); doc.setLineWidth(0.3);
    doc.roundedRect(tblX,tblY,tblW,tblH,R,R,'S');

    /* header + body text (drawn unclipped — all interior) */
    headerText();
    pageTasks.forEach((t,ri)=>{
      const y=bodyTop+ri*rowH; const st=effectiveStatus(t);
      doc.setFont('helvetica','normal'); doc.setFontSize(7.5); setText(RGB.txt);
      /* # — centred */
      doc.text(String(baseIdx+ri+1), colX[0]+cols[0][1]/2, y+rowH/2+1.2, {align:'center'});
      /* Start / End — centred */
      doc.text(fmtD(t.startDate), colX[1]+cols[1][1]/2, y+rowH/2+1.2, {align:'center'});
      doc.text(fmtD(t.endDate),   colX[2]+cols[2][1]/2, y+rowH/2+1.2, {align:'center'});
      /* Task description — left, up to 2 lines */
      const lines=doc.splitTextToSize(plain(t.name), cols[3][1]-3).slice(0,2);
      doc.text(lines, colX[3]+1.6, y+(lines.length>1?2.9:rowH/2+1.2));
      /* Responsible — show ALL names: shrink the font and wrap to as many lines
         as needed so nothing is hidden, while keeping the cell size unchanged */
      { const cw=cols[4][1]-2, cx=colX[4]+cols[4][1]/2, availH=rowH-1.2, txt=(t.responsible||'').trim();
        if(txt){
          let fs=7.5, lines=doc.splitTextToSize(txt, cw);
          const lhOf=s=>s*0.3528*1.04;
          while(fs>3.8 && lines.length*lhOf(fs) > availH){ fs-=0.5; doc.setFontSize(fs); lines=doc.splitTextToSize(txt, cw); }
          doc.setFontSize(fs); const lh=lhOf(fs); let yy=y+(rowH-lines.length*lh)/2+lh*0.78;
          lines.forEach(ln=>{ doc.text(ln, cx, yy, {align:'center'}); yy+=lh; });
          doc.setFontSize(7.5);
        }
      }
      /* Department — show ALL text: shrink the font + wrap like Responsible so
         nothing is hidden, while keeping the cell size unchanged */
      { const cw=cols[5][1]-2, cx=colX[5]+cols[5][1]/2, availH=rowH-1.2, txt=(t.department||'').trim();
        if(txt){
          let fs=7.5, lines=doc.splitTextToSize(txt, cw);
          const lhOf=s=>s*0.3528*1.04;
          while(fs>3.8 && lines.length*lhOf(fs) > availH){ fs-=0.5; doc.setFontSize(fs); lines=doc.splitTextToSize(txt, cw); }
          doc.setFontSize(fs); const lh=lhOf(fs); let yy=y+(rowH-lines.length*lh)/2+lh*0.78;
          lines.forEach(ln=>{ doc.text(ln, cx, yy, {align:'center'}); yy+=lh; });
          doc.setFontSize(7.5);
        }
      }
      /* Status pill text — centred horizontally + vertically (skip when blank) */
      if(st){ doc.setFont('helvetica','bold'); setText(PILL_TX[st]);
        doc.text(statusLabel(st), colX[6]+cols[6][1]/2, y+rowH/2, {align:'center', baseline:'middle'}); }
    });
  }

  if(!sorted.length){
    titleBlock(); header(); gridLines(0); headerText();
    doc.setFont('helvetica','normal'); doc.setFontSize(11); setText(RGB.txtMute);
    doc.text('No tasks in this timeline.', M+3, bodyTop+8);
  } else {
    for(let p=0; p<sorted.length; p+=rowsPerPage){
      if(p>0) doc.addPage();
      renderPage(sorted.slice(p, p+rowsPerPage), p);
    }
  }
  doc.save(`${fileBase}.pdf`);
}

async function exportTimeline(outletId, format='excel'){
  try { if(format==='pdf') await exportPDF(outletId); else await exportExcel(outletId); }
  catch(err){ console.error(err); (window.uiAlert?window.uiAlert:alert)('Export failed: '+err.message, { type:'danger', title:'Export failed' }); }
}

/* ============================== format chooser ============================== */
const fmtOverlay = document.createElement('div');
fmtOverlay.className='modal-overlay';
fmtOverlay.innerHTML=`
  <div class="modal" style="max-width:440px;">
    <div class="modal__header"><div><h3>Choose export format</h3><p>How would you like to export?</p></div>
      <button class="modal__close" id="fmt-close"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
    <div class="modal__body">
      <div class="fmt-row">
        <div class="fmt-card" data-f="pdf"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/></svg><h4>PDF</h4><p>A3 landscape, with Gantt</p></div>
        <div class="fmt-card" data-f="excel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/></svg><h4>Excel</h4><p>Spreadsheet, with Gantt</p></div>
      </div>
    </div>
    <div class="modal__footer"><button class="btn btn--ghost" id="fmt-cancel" style="border-radius:999px;">Cancel</button>
      <button class="btn btn--primary" id="fmt-confirm" style="border-radius:999px;" disabled>Confirm Export</button></div>
  </div>`;
document.body.appendChild(fmtOverlay);
let fmtResolve=null, fmtSel=null;
function fmtClose(v){ fmtOverlay.classList.remove('open'); if(fmtResolve){ fmtResolve(v); fmtResolve=null; } }
fmtOverlay.querySelector('#fmt-close').onclick=()=>fmtClose(null);
fmtOverlay.querySelector('#fmt-cancel').onclick=()=>fmtClose(null);
fmtOverlay.onclick=e=>{ if(e.target===fmtOverlay) fmtClose(null); };
fmtOverlay.querySelectorAll('.fmt-card').forEach(c=>c.onclick=()=>{ fmtSel=c.dataset.f; fmtOverlay.querySelectorAll('.fmt-card').forEach(x=>x.classList.toggle('sel',x===c)); fmtOverlay.querySelector('#fmt-confirm').disabled=false; });
fmtOverlay.querySelector('#fmt-confirm').onclick=()=>fmtClose(fmtSel);
function chooseExportFormat(){ fmtSel=null; fmtOverlay.querySelectorAll('.fmt-card').forEach(x=>x.classList.remove('sel')); fmtOverlay.querySelector('#fmt-confirm').disabled=true; fmtOverlay.classList.add('open'); return new Promise(res=>{ fmtResolve=res; }); }

window.exportOutletTimeline = exportTimeline;
window.chooseExportFormat = chooseExportFormat;

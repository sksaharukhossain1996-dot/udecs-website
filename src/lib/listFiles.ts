// One place for list file export and import across the management software.
// Every list tab exports PDF, CSV, XLSX and TXT from the same rows, and imports
// CSV, TXT and XLSX through the same reader, so formats never drift apart.
import {saveExport} from './exportFile';
import {csvText} from './csvExport';

export type ListFormat='pdf'|'csv'|'xlsx'|'txt';
export const LIST_FORMATS:ListFormat[]=['pdf','csv','xlsx','txt'];
export const FORMAT_LABELS:Record<ListFormat,string>={pdf:'PDF',csv:'CSV',xlsx:'XLSX',txt:'TXT'};

async function logoDataUrl(){const r=await fetch('/UDECS_Logo_Export.png');if(!r.ok)throw Error('Original logo unavailable. Export stopped.');const b=await r.blob();return new Promise<string>((res,rej)=>{const f=new FileReader();f.onload=()=>res(String(f.result));f.onerror=rej;f.readAsDataURL(b)});}
function fileName(title:string,ext:string){const stamp=new Date().toLocaleDateString('en-GB').replace(/\//g,'-');return `UDECS-${title.replace(/[^A-Za-z0-9]+/g,'-')}-${stamp}.${ext}`;}
function textRows(rows:string[][]){return rows.filter(r=>r.some(v=>String(v??'').trim()!=='')).map(r=>r.map(v=>String(v??'').replace(/\s+/g,' ').trim()).join('  |  ')).join('\r\n');}
function tabRows(rows:string[][]){return rows.filter(r=>r.some(v=>String(v??'').trim()!=='')).map(r=>r.map(v=>String(v??'').replace(/[\t\r\n]+/g,' ').trim()).join('\t')).join('\r\n');}

export async function exportList({title,rows,format,legalName}:{title:string;rows:string[][];format:ListFormat;legalName:string}){
 const body=rows.filter(r=>r.some(v=>String(v??'').trim()!==''));if(!body.length)throw Error('Nothing loaded on this screen yet.');
 const stamp=new Date().toLocaleDateString('en-GB');const legal=legalName||'UDECS';
 const head=[`${legal} | udecs.store | ${title} | ${stamp}`];
 if(format==='csv'){await saveExport(new Blob([csvText([head,...body])],{type:'text/csv;charset=utf-8'}),fileName(title,'csv'));return 'Saved CSV';}
 if(format==='txt'){await saveExport(new Blob(['\uFEFF'+[`${legal} | udecs.store | ${title} | ${stamp}`,''].join('\r\n')+'\r\n'+tabRows(body)+'\r\n'],{type:'text/plain;charset=utf-8'}),fileName(title,'txt'));return 'Saved TXT';}
 const img=await logoDataUrl();
 if(format==='pdf'){const{jsPDF}=await import('jspdf');const pdf=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});let page=1,y=45;const top=()=>{pdf.addImage(img,'PNG',10,7,20,20);pdf.setFontSize(13);pdf.text(legal,34,14);pdf.setFontSize(9);pdf.text(`UDECS | udecs.store | ${title} | ${stamp}`,34,22);y=36};const foot=()=>{pdf.addImage(img,'PNG',10,190,12,12);pdf.setFontSize(8);pdf.text(`${legal} | udecs.store | Your trust, our priority`,25,198);pdf.text(`Page ${page}`,273,198)};top();for(const r of body){pdf.setFontSize(8);const lines=pdf.splitTextToSize(r.filter(Boolean).join('  |  '),275);if(y+lines.length*4>184){foot();pdf.addPage();page++;top()}pdf.text(lines,10,y);y+=lines.length*4+1}foot();await saveExport(pdf.output('blob'),fileName(title,'pdf'));return 'Saved PDF';}
 const{default:ExcelJS}=await import('exceljs');const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(title.slice(0,31));const id=wb.addImage({base64:img,extension:'png'});ws.addImage(id,{tl:{col:0,row:0},ext:{width:70,height:55}});ws.getCell('B1').value=legal;ws.getCell('B1').font={bold:true,size:16};ws.getCell('B2').value=`UDECS | udecs.store | ${title} | ${stamp}`;ws.addRow([]);ws.addRow([]);body.forEach(r=>ws.addRow(r));ws.addRow([]);ws.addRow([`${legal} | udecs.store | Your trust, our priority`]);const buf=await wb.xlsx.writeBuffer();await saveExport(new Blob([buf as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),fileName(title,'xlsx'));return 'Saved XLSX';
}

// Reads CSV, TXT (comma or tab separated) and XLSX into CSV text for the
// reviewed import panel. Files are parsed on this device; nothing is uploaded.
export async function readTabularFile(file:File):Promise<string>{
 if(file.size>2000000)throw Error('Use a file under 2 MB.');
 if(/\.xlsx$/i.test(file.name)){
  const{default:ExcelJS}=await import('exceljs');const wb=new ExcelJS.Workbook();await wb.xlsx.load(await file.arrayBuffer());const ws=wb.worksheets[0];if(!ws)throw Error('This spreadsheet has no sheet.');
  const rows:string[][]=[];ws.eachRow({includeEmpty:false},row=>{const vals:unknown[]=(row.values as unknown[])||[];rows.push(vals.slice(1).map(v=>v==null?'':String(typeof v==='object'&&v&&'text'in (v as any)?(v as any).text:v)));});
  if(rows.length<2)throw Error('Spreadsheet needs a header row and at least one data row.');
  const width=rows[0].length;const fixed=rows.map(r=>{const c=[...r];while(c.length<width)c.push('');return c.slice(0,width);});
  return fixed.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
 }
 if(/\.(csv|txt)$/i.test(file.name)){
  const text=await file.text();if(!text.includes(',')){const lines=text.split(/\r?\n/).filter(l=>l.trim()!=='');if(lines.some(l=>l.includes('\t')))return lines.map(l=>l.split('\t').map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n');}
  return text;
 }
 throw Error('Choose a CSV, TXT or XLSX file.');
}

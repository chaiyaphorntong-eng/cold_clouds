"use strict";
const data = window.RADAR_DATA;
const stations = data.stations;
const el = id => document.getElementById(id);
const fmt = new Intl.NumberFormat("th-TH");
const dateFmt = new Intl.DateTimeFormat("th-TH",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Bangkok"});
const dateText = date => dateFmt.format(new Date(date+"T12:00:00+07:00"));
const minute = t => t ? Number(t.slice(0,2))*60+Number(t.slice(3)) : NaN;
const svg=el("map");
const canvas=document.createElement("canvas");
const palette = ["#462478","#3565bd","#029fb8","#53d6aa","#f1d849","#ef8131","#a81835"];
const monthNames = ["","มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน",
  "กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
const sortedDays = [...data.days].sort();
const firstDay = sortedDays[0], lastDay = sortedDays.at(-1);
const initialSelection = {station:"Omkoi",year:"2022",month:"04"};
const pointHint = "คลิกเพื่อดูค่าของช่อง · ลากเพื่อเลื่อนแผนที่";
const state = {active:[], result:null, zoom:1, cx:0, cy:0, w:0, h:0};
function svgNode(name,attrs,parent){
  const node=document.createElementNS("http://www.w3.org/2000/svg",name);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  parent.append(node);
  return node;
}
function label(parent,x,y,name,size,weight,color){
  svgNode("text",{x,y,"text-anchor":"middle","font-size":size,"font-weight":weight,fill:color,stroke:"#f5f8f5","stroke-width":2.7,"paint-order":"stroke"},parent).textContent=name;
}
const edges=[];
for(const p of data.provinces){
  const path=p.rings.map(r=>r.map(([x,y],i)=>(i?"L":"M")+x+" "+(-y)).join("")+"Z").join("");
  svgNode("path",{d:path,fill:"#f1f4ec","fill-rule":"evenodd"},el("land"));
  svgNode("path",{d:path,"clip-rule":"evenodd"},el("thailandClip"));
  edges.push(path);
  label(el("labels"),p.x,-p.y,p.name,10,"600","#374d55");
}
// A light casing separates the dark province lines from every radar color.
const border={d:edges.join(""),"vector-effect":"non-scaling-stroke","stroke-linejoin":"round"};
svgNode("path",{...border,stroke:"white","stroke-width":2.7,"stroke-opacity":0.92},el("provinceEdges"));
svgNode("path",{...border,stroke:"#31434c","stroke-width":1.15},el("provinceEdges"));
const heat=el("heat");
for(const [key,val] of Object.entries({x:data.x0-data.dx/2,y:-(data.y0+(data.ny-.5)*data.dy),width:data.nx*data.dx,height:data.ny*data.dy,preserveAspectRatio:"none"}))heat.setAttribute(key,val);
const checks=stations.map(s=>{
  const l=document.createElement("label"),input=document.createElement("input");
  input.type="checkbox";input.checked=s.id===initialSelection.station;
  l.append(input,document.createTextNode(s.name));el("choices").append(l);return input;
});
el("selectAll").onclick=()=>checks.forEach(c=>c.checked=true);
el("allTime").onchange=()=>{el("from").disabled=el("to").disabled=el("allTime").checked};
el("allTime").onchange();
const yearField = el("year");
const monthField = el("month");
const stationsByYear = new Map();
for (const {station,month} of data.months) {
  const year = month.slice(0,4);
  if (!stationsByYear.has(year)) stationsByYear.set(year,new Set());
  stationsByYear.get(year).add(station);
}
const years = [...stationsByYear.keys()].sort().reverse();
const defaultYear = years.reduce((best,year) =>
  stationsByYear.get(year).size > stationsByYear.get(best).size ? year : best, years[0]);
for (const year of years) yearField.add(new Option(String(Number(year)+543),year));
yearField.add(new Option("ทุกปีในคลัง","all"));
yearField.add(new Option("กำหนดวันที่เอง","custom"));
const availableMonths = [...new Set(data.months.map(m => m.month.slice(5,7)))].sort();
for (const month of availableMonths) monthField.add(new Option(monthNames[Number(month)],month));
const setYearDates = () => {
  const year = yearField.value;
  if (year === "custom") return;
  const start = year === "all" ? firstDay : year+"-01-01";
  const end = year === "all" ? lastDay : year+"-12-31";
  el("start").value = start < firstDay ? firstDay : start;
  el("end").value = end > lastDay ? lastDay : end;
};
for (const id of ["start","end"]) {
  const input = el(id);
  input.min = firstDay;
  input.max = lastDay;
  input.oninput = () => { yearField.value = "custom"; };
}
yearField.value = years.includes(initialSelection.year) ? initialSelection.year : defaultYear;
monthField.value = availableMonths.includes(initialSelection.month) ? initialSelection.month : "";
yearField.onchange = setYearDates;
setYearDates();
const updateResolution = () => {
  el("resolution").disabled = el("mode").value === "scans";
  el("resolutionHint").hidden = el("resolution").disabled || el("resolution").value === "1";
};
el("mode").onchange = el("resolution").onchange = updateResolution;
updateResolution();
el("coverage").textContent = "ช่วงข้อมูลในคลัง "+dateText(firstDay)+" – "+dateText(lastDay);

function visitIndexes(encoded, visit) {
  const bytes = atob(encoded);
  let index = 0, delta = 0, shift = 0;
  for (let i=0; i<bytes.length; i++) {
    const byte = bytes.charCodeAt(i);
    delta |= (byte & 127) << shift;
    if (byte & 128) {
      shift += 7;
    } else {
      index += delta;
      visit(index);
      delta = shift = 0;
    }
  }
}

const insideThailand = data.thailand ? new Uint8Array(data.nx*data.ny) : null;
if (insideThailand) {
  let start = null;
  visitIndexes(data.thailand,i => {
    if (start === null) start = i;
    else {
      insideThailand.fill(1,start,i);
      start = null;
    }
  });
} else {
  el("thailandOnly").checked = false;
  el("thailandOnly").disabled = true;
}

function newResult(options) {
  const {factor, mode} = options;
  const nx = Math.ceil(data.nx/factor), ny = Math.ceil(data.ny/factor);
  return {
    ...options, nx, ny, total:0, flaggedCount:0,
    counts:new Uint32Array(nx*ny),
    scanCounts:options.includeScanCounts ? new Uint32Array(data.nx*data.ny) : null,
    seen:mode === "days" ? new Uint32Array(data.nx*data.ny) : null,
    flagged:new Uint8Array(data.nx*data.ny),
    blockDay:factor > 1 ? new Uint32Array(nx*ny) : null,
    blockHits:factor > 1 ? new Uint8Array(nx*ny) : null,
  };
}

function visitSelectedCells(encoded, {thailandOnly,filter}, mask, include, flag) {
  visitIndexes(encoded, index => {
    if (thailandOnly && !insideThailand[index]) return;
    if (mask?.[index]) {
      flag?.(index);
      if (filter) return;
    }
    include(index);
  });
}

function addScan(encoded, day, result, mask) {
  const {counts,scanCounts,seen,factor,nx,blockDay,blockHits,flagged} = result;
  const token = day+1;
  visitSelectedCells(encoded,result,mask,index => {
    if (scanCounts) scanCounts[index]++;
    if (!seen) {
      counts[index]++;
      return;
    }
    if (seen[index] === token) return;
    seen[index] = token;
    if (factor === 1) {
      counts[index]++;
      return;
    }
    const row = Math.floor(index/data.nx);
    const col = index%data.nx;
    const block = Math.floor(row/factor)*nx + Math.floor(col/factor);
    if (blockDay[block] !== token) {
      blockDay[block] = token;
      blockHits[block] = 0;
    }
    if (++blockHits[block] === 3) counts[block]++;
  },index => {
    if (!flagged[index]) {
      flagged[index] = 1;
      result.flaggedCount++;
    }
  });
}
function view(){
  const w=state.w/state.zoom,h=state.h/state.zoom;
  svg.setAttribute("viewBox",[state.cx-w/2,state.cy-h/2,w,h].join(" "));
}
function resetView(){
  const selected=state.active.map(i=>stations[i]);
  const xs=selected.map(s=>s.x),ys=selected.map(s=>-s.y);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  state.cx=(xmin+xmax)/2;state.cy=(ymin+ymax)/2;state.zoom=1;
  state.w=xmax-xmin+545;state.h=ymax-ymin+545;view();
}
function frequencyScale(counts) {
  let minimum = Infinity, peak = 0, occupied = 0;
  for (const count of counts) {
    if (!count) continue;
    minimum = Math.min(minimum,count);
    peak = Math.max(peak,count);
    occupied++;
  }
  if (!occupied) return {peak:0,cap:0,classes:[]};

  const histogram = new Uint32Array(peak+1);
  for (const count of counts) if (count) histogram[count]++;
  const rank = Math.ceil(occupied*0.98);
  let cap = minimum, cumulative = histogram[cap];
  while (cumulative < rank) cumulative += histogram[++cap];
  // Keep the lowest positive frequency distinct even when almost every cell has that value.
  if (cap === minimum && peak > minimum) cap++;

  const bands = Math.min(palette.length,cap-minimum+1);
  const classes = [minimum];
  for (let band=1; band<bands; band++) {
    const ideal = Math.round(minimum*(cap/minimum)**(band/(bands-1)));
    classes.push(Math.min(cap-(bands-1-band),Math.max(classes.at(-1)+1,ideal)));
  }
  return {peak,cap,classes};
}

function drawHeat({counts,nx,ny,factor,thailandOnly}) {
  canvas.width = nx;
  canvas.height = ny;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(nx,ny);
  const {peak,cap,classes} = frequencyScale(counts);
  const classColors = classes.map((_,i) => classes.length === 1 ? palette[3] :
    palette[Math.round(i*(palette.length-1)/(classes.length-1))]);
  const colors = classColors.map(color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16)));
  const swatches = el("swatches");
  swatches.replaceChildren();
  classes.forEach((lower,i) => {
    const last = i === classes.length-1;
    const upper = last ? peak : classes[i+1]-1;
    const text = last && cap < peak ? "≥"+fmt.format(lower) :
      lower === upper ? fmt.format(lower) : fmt.format(lower)+"–"+fmt.format(upper);
    const item = document.createElement("span");
    item.className = "swatch";
    const swatch = document.createElement("i");
    swatch.style.background = classColors[i];
    item.append(swatch,document.createTextNode(text));
    swatches.append(item);
  });
  for (let i=0; i<counts.length; i++) {
    const count = counts[i];
    if (!count) continue;
    let band = 0;
    while (band+1 < classes.length && count >= classes[band+1]) band++;
    const row = Math.floor(i/nx), col = i%nx;
    const px = ((ny-1-row)*nx+col)*4;
    img.data.set(colors[band],px);
    img.data[px+3] = 240;
  }
  const width = data.dx * nx * factor, height = data.dy * ny * factor;
  heat.setAttribute("width",width);
  heat.setAttribute("height",height);
  heat.setAttribute("y",-(data.y0-data.dy/2+height));
  heat.setAttribute("clip-path",thailandOnly ? "url(#thailandClip)" : "none");
  ctx.putImageData(img,0,0);
  heat.setAttribute("href",canvas.toDataURL());
  return {peak,cap};
}

async function loadMonth(m) {
  if (!window.RADAR_CHUNKS?.[m.key]) {
    await new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.onload = () => { script.remove(); resolve(); };
      script.onerror = () => { script.remove(); reject(new Error(m.url)); };
      script.src = m.url;
      document.head.append(script);
    });
  }
  const bytes = Uint8Array.from(atob(window.RADAR_CHUNKS[m.key]), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}

const masks = new Map();
function qualityMask(station, year) {
  const key = station+"-"+year;
  const encoded = data.quality?.[key];
  if (!encoded) return;
  if (!masks.has(key)) {
    const mask = new Uint8Array(data.nx*data.ny);
    visitIndexes(encoded,i => { mask[i] = 1; });
    masks.set(key,mask);
  }
  return masks.get(key);
}

async function collect(result, {onDay,progress=el("status")} = {}) {
  const {start,end,from,to,active,commonDays,monthOfYear} = result;
  const stationStats = stations.map(() => ({days:new Set(),scans:0}));
  const days = new Set();
  const groups = new Map();
  const firstMonth = start.slice(0,7), lastMonth = end.slice(0,7);
  for (const m of data.months) {
    if (!active.includes(m.station) || m.month < firstMonth || m.month > lastMonth) continue;
    if (monthOfYear && m.month.slice(5,7) !== monthOfYear) continue;
    if (!groups.has(m.month)) groups.set(m.month,[]);
    groups.get(m.month).push(m);
  }
  const months = [...groups.keys()].sort();
  for (const [index,month] of months.entries()) {
    progress.textContent = "กำลังรวมข้อมูลเดือนที่ "+(index+1)+" / "+months.length;
    // Group all selected stations by date before counting so shared detections count once.
    const daily = new Map();
    for (const m of groups.get(month)) {
      const mask = qualityMask(m.station,month.slice(0,4));
      for (const [d,t,encoded,s] of await loadMonth(m)) {
        const day = data.days[d];
        if (day < start || day > end || t < from || t >= to) continue;
        if (!daily.has(d)) daily.set(d,{scans:new Map(),records:[]});
        const entry = daily.get(d);
        entry.scans.set(s,(entry.scans.get(s) || 0)+1);
        entry.records.push({time:t,encoded,station:s,mask});
      }
    }
    const orderedDays = [...daily.keys()].sort((a,b) => data.days[a].localeCompare(data.days[b]));
    for (const day of orderedDays) {
      const {scans,records} = daily.get(day);
      if (commonDays && scans.size !== active.length) continue;
      days.add(data.days[day]);
      for (const [station,n] of scans) {
        stationStats[station].days.add(data.days[day]);
        stationStats[station].scans += n;
        result.total += n;
      }
      if (onDay) onDay(data.days[day],records);
      else for (const {encoded,mask} of records) if (encoded) addScan(encoded,day,result,mask);
    }
    await new Promise(resolve => setTimeout(resolve,0));
  }
  return {stationStats,days};
}

function selectionError({start,end,from,to,active}) {
  if (!active.length) return "กรุณาเลือกอย่างน้อยหนึ่งสถานี";
  if (!start || !end || start > end) return "ตรวจสอบลำดับวันที่เริ่มต้นและสิ้นสุด";
  if (!(from < to)) return "เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น";
  return "";
}

async function render() {
  const start = el("start").value, end = el("end").value, full = el("allTime").checked;
  const startTime = el("from").value, endTime = el("to").value;
  const from = full ? 0 : minute(startTime), to = full ? 1440 : minute(endTime);
  const active = checks.flatMap((c,i) => c.checked ? [i] : []);
  const error = selectionError({start,end,from,to,active});
  el("message").textContent = error;
  if (error) return;
  const mode = el("mode").value;
  const factor = mode === "days" ? Number(el("resolution").value) : 1;
  const filter = el("quality").checked;
  const commonDays = el("commonDays").checked;
  const thailandOnly = Boolean(insideThailand && el("thailandOnly").checked);
  const monthOfYear = monthField.value;
  const result = newResult({start,end,from,to,active,mode,factor,filter,commonDays,thailandOnly,monthOfYear});
  const {stationStats,days} = await collect(result);
  const refit = active.join() !== state.active.join();
  const {peak,cap} = drawHeat(result);
  state.active = active;
  state.result = result;
  el("markers").replaceChildren();
  el("ranges").replaceChildren();
  el("rows").replaceChildren();
  for (const i of active) {
    const s=stations[i], x=s.x, y=-s.y;
    svgNode("circle",{cx:x,cy:y,r:240,fill:"none",stroke:"#177a80","stroke-width":1.3,"stroke-dasharray":"5 4"},el("ranges"));
    svgNode("path",{d:"M"+x+" "+(y-6)+"l6 11h-12z",fill:"#093c52",stroke:"white","stroke-width":1.5},el("markers"));
    label(el("markers"),x,y-10,s.name,14,700,"#093c52");
    const tr=el("rows").insertRow(), days=[...stationStats[i].days].sort();
    for (const v of [s.name,days.length ? dateText(days[0])+" – "+dateText(days.at(-1)) : "ไม่มีรอบสแกน",
      fmt.format(days.length),fmt.format(stationStats[i].scans)]) tr.insertCell().textContent=v;
  }
  const unit = mode === "days" ? "วัน" : "ครั้ง";
  el("mapTitle").textContent = mode === "days" ? "จำนวนวันที่ตรวจพบเมฆเย็น" : "จำนวนรอบสแกนที่ตรวจพบเมฆเย็น";
  el("legendUnit").textContent = "จำนวน"+unit;
  el("dayCount").textContent = fmt.format(days.size);
  el("scanCount").textContent = fmt.format(result.total);
  el("peak").textContent = result.total ? fmt.format(peak) : "—";
  el("peakUnit").textContent = unit;
  el("scaleNote").textContent = !peak ? "" : cap < peak ?
    "สเกลอัตโนมัติ · ตั้งแต่ "+fmt.format(cap)+" "+unit+" ใช้สีสูงสุดร่วมกัน" :
    "สเกลอัตโนมัติตามข้อมูลที่เลือก";
  el("period").textContent = dateText(start)+" – "+dateText(end)+" · "+
    (monthOfYear ? "เฉพาะเดือน"+monthNames[Number(monthOfYear)]+" · " : "")+
    (full ? "ทุกรอบเวลาที่มี" : startTime+"–"+endTime+" น.")+" · "+active.length+" สถานี · "+factor+" × "+factor+" กม."+
    (thailandOnly ? " · เฉพาะในประเทศไทย" : "")+
    (commonDays ? " · เฉพาะวันที่มีสแกนครบทุกสถานีที่เลือก" : "");
  el("point").textContent = !result.total ? "ไม่มีรอบสแกนในช่วงที่เลือก" :
    peak ? pointHint : "มีรอบสแกน แต่ไม่พบจุดที่เข้าเกณฑ์ในมุมมองนี้";
  el("qualityStatus").textContent = result.flaggedCount ?
    (filter ? "คัดกรองผลตรวจที่เข้าข่ายสัญญาณซ้ำสูงใน " : "กำลังแสดงผลตรวจที่เข้าข่ายสัญญาณซ้ำสูงใน ")+
    fmt.format(result.flaggedCount)+" ช่องขนาด 1 × 1 กม." : "";
  if (refit) resetView();
}
el("plus").onclick=()=>{state.zoom=Math.min(16,state.zoom*1.5);view()};
el("minus").onclick=()=>{state.zoom=Math.max(.75,state.zoom/1.5);view()};
el("reset").onclick=resetView;
let drag;
svg.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,cx:state.cx,cy:state.cy,scale:svg.getScreenCTM().a,moved:false};
  svg.setPointerCapture(e.pointerId);
};
svg.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>3)drag.moved=true;
  if(drag.moved){state.cx=drag.cx-dx/drag.scale;state.cy=drag.cy-dy/drag.scale;view()}
};
svg.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  if (!drag.moved && state.result?.total) {
    const {counts,nx,factor,mode,flagged,filter,thailandOnly} = state.result;
    const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const col = Math.round((p.x-data.x0)/data.dx), row = Math.round((-p.y-data.y0)/data.dy);
    if (col < 0 || col >= data.nx || row < 0 || row >= data.ny) {
      el("point").textContent = "นอกกริดข้อมูล";
    } else if (thailandOnly && !insideThailand[row*data.nx+col]) {
      el("point").textContent = "นอกขอบเขตประเทศไทยที่ใช้คำนวณ";
    } else {
      const count = counts[Math.floor(row/factor)*nx+Math.floor(col/factor)];
      const unit = mode === "days" ? "วัน" : "ครั้ง";
      const note = flagged[row*data.nx+col] ? (filter ? " · มีผลตรวจที่ถูกคัดกรอง" : " · พบสัญญาณซ้ำสูง") : "";
      el("point").textContent = count ?
        "พบ "+fmt.format(count)+" "+unit+" · ช่อง "+factor+" × "+factor+" กม."+note :
        "ไม่มีผลตรวจที่แสดงในช่องนี้"+note;
    }
  }
  drag=null;
};
svg.onpointercancel=()=>drag=null;
let busy=false;
async function apply(){
  if(busy)return;
  busy=true;
  const btn=document.querySelector(".apply");
  btn.disabled=true;el("status").textContent="กำลังเตรียมแผนที่…";
  try{await render()}
  catch(error){
    console.error(error);
    el("message").textContent="อ่านข้อมูลไม่สำเร็จ กรุณาเปิดไฟล์ฉบับเต็มด้วย Chrome หรือ Edge รุ่นปัจจุบันแล้วลองอีกครั้ง";
  }finally{btn.disabled=false;busy=false;el("status").textContent=""}
}
el("filters").onsubmit=e=>{e.preventDefault();apply()};
const products=window.RADAR_PRODUCTS||[];
const stationNames={Omkoi:"อมก๋อย",Banphue:"บ้านผือ",Phimai:"พิมาย",Takhli:"ตาคลี"};
products.forEach(([path],i)=>{
  const parts=path.split("/"),name=stationNames[parts[2]];
  let title=path;
  if(name){
    let period="ทั้งหมด";
    if(parts[3]==="monthly")period=monthNames[Number(parts[4])];
    if(parts[3]==="hourly"){const h=Number(parts[4].split("_")[0]);period=h+".00–"+(h+1)+".00 น."}
    title=name+" · "+period;
  }
  el("product").add(new Option(title,i));
});
function showProduct(){if(products.length)el("archiveImage").src="data:image/webp;base64,"+products[el("product").value][1]}
el("product").onchange=showProduct;
el("productsPanel").ontoggle=e=>{if(e.target.open)showProduct()};
apply();

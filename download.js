"use strict";

const downloadStatus = el("downloadStatus");
const downloadChecks = stations.map(station => {
  const label = document.createElement("label");
  label.className = "check";
  const input = document.createElement("input");
  input.type = "checkbox";
  label.append(input,document.createTextNode(station.name));
  el("downloadChoices").append(label);
  return input;
});
for (const month of availableMonths) el("downloadMonth").add(new Option(monthNames[Number(month)],month));
for (const id of ["downloadStart","downloadEnd"]) {
  el(id).min = firstDay;
  el(id).max = lastDay;
}
el("downloadThailand").disabled = !insideThailand;

function updateDownloadTimes() {
  el("downloadFrom").disabled = el("downloadTo").disabled = el("downloadAllTime").checked;
}

function copyDownloadFilters() {
  const values = {downloadStart:"start",downloadEnd:"end",downloadMonth:"month",
    downloadFrom:"from",downloadTo:"to"};
  const toggles = {downloadAllTime:"allTime",downloadThailand:"thailandOnly",
    downloadQuality:"quality",downloadCommonDays:"commonDays"};
  for (const [target,source] of Object.entries(values)) el(target).value = el(source).value;
  for (const [target,source] of Object.entries(toggles)) el(target).checked = el(source).checked;
  downloadChecks.forEach((input,i) => { input.checked = checks[i].checked; });
  updateDownloadTimes();
}

el("downloadAllTime").onchange = updateDownloadTimes;
el("copyDownloadFilters").onclick = copyDownloadFilters;
copyDownloadFilters();

const descriptions = {
  daily:"วันที่ สถานี จำนวนรอบสแกน จำนวนรอบที่ตรวจพบ และจำนวนช่องที่ตรวจพบ เหมาะสำหรับ Excel",
  grid:"พิกัดละติจูด/ลองจิจูด WGS84 พร้อมจำนวนวันและรอบที่ตรวจพบ ใช้กับ Power BI หรือ GIS",
  scans:"เวลา สถานี และตำแหน่งช่องตรวจพบของแต่ละรอบ พร้อมรายละเอียดการถอดข้อมูลในไฟล์",
};
const formatField = el("downloadFormat");
formatField.onchange = () => { el("downloadFormatHint").textContent = descriptions[formatField.value]; };
formatField.onchange();

function downloadSelection() {
  const allTime = el("downloadAllTime").checked;
  return {
    start:el("downloadStart").value,end:el("downloadEnd").value,
    from:allTime ? 0 : minute(el("downloadFrom").value),
    to:allTime ? 1440 : minute(el("downloadTo").value),
    active:downloadChecks.flatMap((input,i) => input.checked ? [i] : []),
    monthOfYear:el("downloadMonth").value,
    thailandOnly:Boolean(insideThailand && el("downloadThailand").checked),
    filter:el("downloadQuality").checked,commonDays:el("downloadCommonDays").checked,
  };
}

function csvRow(values) {
  return values.map(value => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? '"'+text.replaceAll('"','""')+'"' : text;
  }).join(",")+"\r\n";
}

async function exportDaily(selection) {
  const parts = ["\ufeffdate_local,station_id,station_name,scan_count,scans_with_detections,distinct_detected_cells_1km\r\n"];
  let rowCount = 0;
  const result = {...selection,total:0};
  const {days} = await collect(result,{progress:downloadStatus,onDay(date,records) {
    const byStation = new Map();
    for (const {station,encoded,mask} of records) {
      if (!byStation.has(station)) byStation.set(station,{scans:0,positive:0,cells:new Set()});
      const stats = byStation.get(station);
      stats.scans++;
      let detected = false;
      if (encoded) visitSelectedCells(encoded,selection,mask,index => {
        detected = true;
        stats.cells.add(index);
      });
      if (detected) stats.positive++;
    }
    for (const station of selection.active) {
      const stats = byStation.get(station);
      if (!stats) continue;
      const {id,name} = stations[station];
      parts.push(csvRow([date,id,name,stats.scans,stats.positive,stats.cells.size]));
      rowCount++;
    }
  }});
  return {parts,rowCount,scans:result.total,days:days.size,extension:"csv",mime:"text/csv;charset=utf-8"};
}

// Invert the WGS84 azimuthal equidistant grid using the Vincenty direct solution.
const radians = Math.PI/180;
const semiMajor = 6378.137;
const flattening = 1/298.257223563;
const semiMinor = semiMajor*(1-flattening);
const reducedLat = Math.atan((1-flattening)*Math.tan(data.lat*radians));
const sinReduced = Math.sin(reducedLat), cosReduced = Math.cos(reducedLat);
function geographicCenter(x,y) {
  const azimuth = Math.atan2(x,y);
  const cosAzimuth = Math.cos(azimuth), sinAzimuth = Math.sin(azimuth);
  const sigma1 = Math.atan2(sinReduced,cosReduced*cosAzimuth);
  const sinAlpha = cosReduced*sinAzimuth, cosAlphaSquared = 1-sinAlpha*sinAlpha;
  const u2 = cosAlphaSquared*((semiMajor/semiMinor)**2-1);
  const a = 1+(u2/16384)*(4096+u2*(-768+u2*(320-175*u2)));
  const b = (u2/1024)*(256+u2*(-128+u2*(74-47*u2)));
  const baseline = Math.hypot(x,y)/(semiMinor*a);
  let sigma = baseline;
  for (let iteration=0; iteration<8; iteration++) {
    const sn = Math.sin(sigma), cs = Math.cos(sigma), middle = Math.cos(2*sigma1+sigma);
    const square = middle*middle;
    const correction = b*sn*(middle+(b/4)*(cs*(-1+2*square)-(b/6)*middle*(-3+4*sn*sn)*(-3+4*square)));
    const next = baseline+correction;
    if (Math.abs(next-sigma) < 1e-12) {
      sigma = next;
      break;
    }
    sigma = next;
  }
  const sn = Math.sin(sigma), cs = Math.cos(sigma), middle = Math.cos(2*sigma1+sigma);
  const term = sinReduced*sn-cosReduced*cs*cosAzimuth;
  const lat = Math.atan2(sinReduced*cs+cosReduced*sn*cosAzimuth,(1-flattening)*Math.hypot(sinAlpha,term));
  const lambda = Math.atan2(sn*sinAzimuth,cosReduced*cs-sinReduced*sn*cosAzimuth);
  const c = flattening*cosAlphaSquared*(4+flattening*(4-3*cosAlphaSquared))/16;
  const correction = (1-c)*flattening*sinAlpha*(sigma+c*sn*(middle+c*cs*(-1+2*middle*middle)));
  const longitude = data.lon+(lambda-correction)/radians;
  return [lat/radians,((longitude+540)%360)-180];
}

async function exportGrid(selection) {
  const result = newResult({...selection,mode:"days",factor:1,includeScanCounts:true});
  const {days} = await collect(result,{progress:downloadStatus});
  const parts = ["\ufefflatitude,longitude,grid_row,grid_col,x_km,y_km,days_detected,scans_detected\r\n"];
  let rowCount = 0, rows = [];
  for (let index=0; index<result.counts.length; index++) {
    const count = result.counts[index];
    if (!count) continue;
    const row = Math.floor(index/data.nx), col = index%data.nx;
    const x = data.x0+col*data.dx, y = data.y0+row*data.dy;
    const [lat,lon] = geographicCenter(x,y);
    rows.push(csvRow([lat.toFixed(6),lon.toFixed(6),row,col,x,y,count,result.scanCounts[index]]));
    rowCount++;
    if (rows.length >= 8192) {
      parts.push(rows.join(""));
      rows = [];
      downloadStatus.textContent = "กำลังสร้างไฟล์ · "+fmt.format(rowCount)+" ช่อง";
      await new Promise(resolve => setTimeout(resolve,0));
    }
  }
  if (rows.length) parts.push(rows.join(""));
  return {parts,rowCount,scans:result.total,days:days.size,extension:"csv",mime:"text/csv;charset=utf-8"};
}

function timeText(minutes) {
  return String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");
}

function encodeSelectedCells(encoded,selection,mask) {
  if (!encoded || (!selection.thailandOnly && !(selection.filter && mask))) return encoded;
  let previous = 0, bytes = "";
  visitSelectedCells(encoded,selection,mask,index => {
    let delta = index-previous;
    while (delta >= 128) {
      bytes += String.fromCharCode((delta&127)|128);
      delta >>>= 7;
    }
    bytes += String.fromCharCode(delta);
    previous = index;
  });
  return btoa(bytes);
}

async function exportScans(selection) {
  const grid = {columns:data.nx,rows:data.ny,x0_km:data.x0,y0_km:data.y0,dx_km:data.dx,dy_km:data.dy,
    crs:`+proj=aeqd +lat_0=${data.lat} +lon_0=${data.lon} +datum=WGS84 +units=km`};
  const metadata = {format:"radar-detection-scans-v1",time_zone:"Asia/Bangkok",target_height_km:data.z,
    selection:{date_start:selection.start,date_end:selection.end,month_of_year:selection.monthOfYear || null,
      time_from:timeText(selection.from),time_to_exclusive:timeText(selection.to),
      thailand_only:selection.thailandOnly,filter_persistent_echoes:selection.filter,common_days:selection.commonDays},
    stations:selection.active.map(i => ({id:stations[i].id,name:stations[i].name})),grid,
    encoding:"cells is Base64 unsigned variable-length deltas (7 bits per byte, high bit means more). Sum deltas to get zero-based indices. Index = row * columns + column. Rows increase northward. Empty cells means no detections passing the selected filters.",
  };
  const parts = [JSON.stringify(metadata).slice(0,-1)+',"scans":['];
  let rowCount = 0;
  const result = {...selection,total:0};
  const {days} = await collect(result,{progress:downloadStatus,onDay(date,records) {
    records.sort((a,b) => a.time-b.time || a.station-b.station);
    const rows = records.map(({time,station,encoded,mask}) => JSON.stringify({date,time:timeText(time),station_id:stations[station].id,
      cells:encodeSelectedCells(encoded,selection,mask)}));
    parts.push((rowCount ? ",\n" : "\n")+rows.join(",\n"));
    rowCount += rows.length;
  }});
  parts.push("\n]}\n");
  return {parts,rowCount,scans:result.total,days:days.size,extension:"json",mime:"application/json"};
}

function saveDownload(file,name) {
  const url = URL.createObjectURL(new Blob(file.parts,{type:file.mime}));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
}

const exporters = {daily:exportDaily,grid:exportGrid,scans:exportScans};
const downloadButton = el("downloadButton");
async function downloadData() {
  if (downloadButton.disabled) return;
  const selection = downloadSelection();
  const message = el("downloadMessage");
  message.textContent = selectionError(selection);
  downloadStatus.textContent = "";
  if (message.textContent) return;

  const format = formatField.value;
  downloadButton.disabled = true;
  try {
    downloadStatus.textContent = "กำลังเตรียมข้อมูล…";
    const file = await exporters[format](selection);
    if (!file.rowCount) {
      message.textContent = file.scans ? "ไม่มีช่องตรวจพบสำหรับส่งออกตามตัวกรองที่เลือก" : "ไม่มีรอบสแกนในช่วงที่เลือก";
      downloadStatus.textContent = "";
      return;
    }
    const stationsText = selection.active.length === stations.length ? "all" : selection.active.map(i => stations[i].id).join("-");
    const month = selection.monthOfYear ? "_m"+selection.monthOfYear : "";
    const timeWindow = selection.from === 0 && selection.to === 1440 ? "" :
      "_"+timeText(selection.from).replace(":","")+"-"+timeText(selection.to).replace(":","");
    const scope = (selection.thailandOnly ? "_th" : "")+(selection.filter ? "_qc" : "")+(selection.commonDays ? "_common" : "");
    const name = `radar-${format}_${stationsText}_${selection.start}_to_${selection.end}${month}${timeWindow}${scope}.${file.extension}`;
    saveDownload(file,name);
    downloadStatus.textContent = "เตรียมไฟล์แล้ว · "+fmt.format(file.days)+" วัน · "+fmt.format(file.scans)+" รอบสแกน";
  } catch (error) {
    console.error(error);
    message.textContent = "สร้างไฟล์ดาวน์โหลดไม่สำเร็จ กรุณาลองอีกครั้ง";
    downloadStatus.textContent = "";
  } finally {
    downloadButton.disabled = false;
  }
}

el("downloadForm").onsubmit = event => { event.preventDefault(); return downloadData(); };

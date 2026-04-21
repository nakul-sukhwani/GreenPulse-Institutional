const fs = require('fs');

function testParse(csvString) {
  const text = csvString;
  const rows = text.split('\n').filter(row => row.trim() !== '');
  if (rows.length < 2) return;

  const firstLine = rows[0];
  const delimiters = [',', ';', '\t', '|'];
  const sortedDelims = delimiters.map(d => ({
    d, c: (firstLine.split(d).length - 1)
  })).sort((a,b) => b.c - a.c);

  let delimiter = sortedDelims[0].c > 0 ? sortedDelims[0].d : ',';
  let rawHeaders = firstLine.split(delimiter).map(h => h.trim().toLowerCase().replace(/["']/g, ''));
  
  if (rawHeaders.length < 2 && sortedDelims[1] && sortedDelims[1].c > 0) {
    delimiter = sortedDelims[1].d;
    rawHeaders = firstLine.split(delimiter).map(h => h.trim().toLowerCase().replace(/["']/g, ''));
  }
  const headers = rawHeaders;
  console.log("Headers:", headers);
  console.log("Delimiter:", delimiter);
  
  const findIdx = (keywords) => {
    const idx = headers.findIndex(h => keywords.some(k => h === k || h.startsWith(k + " ") || h.endsWith(" " + k)));
    if (idx !== -1) return idx;
    return headers.findIndex(h => keywords.some(k => h.includes(k)));
  };
  
  let blockIdx = findIdx(['block', 'building', 'zone', 'facility', 'meter', 'asset', 'node', 'location', 'tag', 'id', 'name', 'area', 'dept']);
  let consIdx = findIdx(['units', 'cons', 'usage', 'kw', 'energy', 'total', 'active', 'reading', 'kwh', 'load', 'consumption']);
  const timeIdx = findIdx(['time', 'read', 'hour', 'date', 'period', 'timestamp']);
  const pfIdx = findIdx(['pf', 'factor', 'power', 'cosine', 'efficiency']);
  const peakIdx = findIdx(['peak', 'demand', 'max', 'load']);

  console.log("Initial Indices:", {blockIdx, consIdx, timeIdx, pfIdx, peakIdx});

  // Auto-Recovery: Guess indices if mapping fails
  const firstDataRow = rows[1].split(delimiter).map(c => c.trim());
  if (blockIdx === -1) blockIdx = firstDataRow.findIndex(v => isNaN(parseFloat(v)) && v.length > 2);
  if (consIdx === -1) consIdx = firstDataRow.findIndex(v => !isNaN(parseFloat(v)) && parseFloat(v) > 0);

  console.log("Final Indices:", {blockIdx, consIdx, timeIdx, pfIdx, peakIdx});

  const dataRows = rows.slice(1).map(row => {
    const cols = row.split(delimiter).map(c => c.trim());
    const safeGet = (idx) => cols[idx] || '';
    const safeNum = (idx, fallback = 0) => {
      if (idx === -1) return fallback;
      const val = parseFloat(cols[idx]);
      return isNaN(val) ? fallback : val;
    };
    
    return {
      block: safeGet(blockIdx) || 'Institutional Node',
      cons: safeNum(consIdx, 0),
      time: safeGet(timeIdx) || '00:00:00',
      pf: safeNum(pfIdx, 0.95),
      peak: safeNum(peakIdx, 0)
    };
  }).filter(r => r.cons > 0 || r.peak > 0);
  
  console.log("Parsed rows:", dataRows.length);
  if (dataRows.length > 0) {
      console.log("Sample row:", dataRows[0]);
  }
}

const basicCsv = `Block,Units,Time,PF,Peak
Admin,120,10:00,0.95,50
Tech,80,11:00,0.90,40`;

console.log("---- Basic CSV ----");
testParse(basicCsv);

console.log("\n---- Asset CSV ----");
const assetCsv = `Asset Name;Reading (KWH);Timestamp;PF;Demand
Physics Labs;150;2026-04-21 10:00:00;0.98;25
Admin Hub;45;2026-04-21 11:15:00;0.92;10`;
testParse(assetCsv);

console.log("\n---- Generic Sample CSV ----");
testParse(fs.readFileSync('c:/Users/nakul/.gemini/antigravity/brain/6ef1a7bb-78f0-4e97-9e28-0911a1c32db6/sample_meter_data.csv', 'utf8'));


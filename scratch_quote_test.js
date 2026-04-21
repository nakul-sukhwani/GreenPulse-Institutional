function test() {
  const delimited = 'Block,"1,200.50","2026-04-21 10:00:00",0.95';
  const delimiter = ',';
  
  const splitCSV = (str, delim) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if (char === '"') inQuotes = !inQuotes;
      else if (char === delim && !inQuotes) { result.push(current); current = ''; }
      else current += char;
    }
    result.push(current);
    return result;
  };
  
  const cols = splitCSV(delimited, delimiter).map(c => c.trim());
  console.log("Cols:", cols);
  
  const safeGet = (idx) => cols[idx] ? cols[idx].replace(/["']/g, '') : '';
  const safeNum = (idx, fallback = 0) => {
    if (idx === -1 || !cols[idx]) return fallback;
    const cleanVal = cols[idx].replace(/['",]/g, '').trim();
    const val = parseFloat(cleanVal);
    return isNaN(val) ? fallback : val;
  };
  
  console.log("Safe Get 0:", safeGet(0));
  console.log("Safe Get 1 (Raw):", safeGet(1)); // Should be 1,200.50
  console.log("Safe Num 1:", safeNum(1)); // Should be 1200.5
  console.log("Safe Num 3:", safeNum(3)); // Should be 0.95
}
test();

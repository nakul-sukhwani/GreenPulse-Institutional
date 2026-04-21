'use client';

import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BarChart3, Upload, FileText, Download, Activity, Zap,
  Leaf, TrendingDown, TrendingUp, AlertTriangle, CheckCircle2,
  Building2, Clock, ChevronRight, Eye, Trash2, PieChart
} from 'lucide-react';

// Emission factor for India grid (kg CO2e per kWh)
const EMISSION_FACTOR = 0.716;

function gradeFromScore(score) {
  if (score >= 90) return { grade: 'A+', color: 'text-emerald-600', bg: 'bg-emerald-50' };
  if (score >= 80) return { grade: 'A', color: 'text-emerald-500', bg: 'bg-emerald-50' };
  if (score >= 65) return { grade: 'B', color: 'text-amber-500', bg: 'bg-amber-50' };
  if (score >= 50) return { grade: 'C', color: 'text-orange-500', bg: 'bg-orange-50' };
  return { grade: 'D', color: 'text-rose-500', bg: 'bg-rose-50' };
}

function parseCSV(text) {
  const rows = text.split('\n').filter(r => r.trim());
  if (rows.length < 2) return null;

  const firstLine = rows[0];
  const delimiters = [',', ';', '\t', '|'];
  const sortedDelims = delimiters.map(d => ({ d, c: (firstLine.split(d).length - 1) })).sort((a, b) => b.c - a.c);
  let delimiter = sortedDelims[0].c > 0 ? sortedDelims[0].d : ',';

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

  const headers = splitCSV(firstLine, delimiter).map(h => h.trim().toLowerCase().replace(/["']/g, ''));
  const findIdx = (keywords) => {
    for (const k of keywords) {
      const idx = headers.findIndex(h => h === k);
      if (idx !== -1) return idx;
    }
    for (const k of keywords) {
      const idx = headers.findIndex(h => h.startsWith(k + "_") || h.endsWith("_" + k) || h.startsWith(k + " ") || h.endsWith(" " + k));
      if (idx !== -1) return idx;
    }
    for (const k of keywords) {
      const idx = headers.findIndex(h => h.includes(k));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  let blockIdx = findIdx(['block', 'building', 'zone', 'facility', 'meter', 'node', 'location', 'name', 'area']);
  let consIdx = findIdx(['units', 'cons', 'usage', 'kw', 'energy', 'total', 'reading', 'kwh']);
  let timeIdx = findIdx(['time', 'hour', 'date', 'period', 'timestamp']);
  let pfIdx = findIdx(['pf', 'factor', 'power', 'cosine']);

  // Auto-Recovery for missing headers
  let dataRowIdx = 1;
  while (dataRowIdx < rows.length && splitCSV(rows[dataRowIdx], delimiter).length < 2) dataRowIdx++;
  if (dataRowIdx < rows.length) {
      const firstDataRow = splitCSV(rows[dataRowIdx], delimiter).map(c => c.trim().replace(/["']/g, ''));
      if (blockIdx === -1) blockIdx = firstDataRow.findIndex(v => isNaN(parseFloat(v.replace(/,/g, ''))) && v.trim().length > 1);
      if (consIdx  === -1) consIdx  = firstDataRow.findIndex((v, i) => i !== blockIdx && !isNaN(parseFloat(v.replace(/,/g, ''))) && parseFloat(v.replace(/,/g, '')) > 0);
      if (consIdx === -1 && firstDataRow.length >= 2) consIdx = blockIdx === 0 ? 1 : 0;
  }

  const dataRows = rows.slice(1).map(row => {
    const cols = splitCSV(row, delimiter).map(c => c.trim());
    if (cols.length < 2) return null;
    
    const safeGet = (idx) => (idx !== -1 && cols[idx]) ? cols[idx].replace(/["']/g, '').trim() : '';
    const safeNum = (idx, fallback) => {
      if (idx === -1 || !cols[idx]) return fallback;
      const val = parseFloat(cols[idx].replace(/["',]/g, '').trim());
      return isNaN(val) ? fallback : val;
    };

    return { 
      block: safeGet(blockIdx) || 'Unknown Zone', 
      cons: safeNum(consIdx, 0),
      time: safeGet(timeIdx),
      pf: safeNum(pfIdx, 0.85)
    };
  }).filter(r => r && r.cons > 0);

  return dataRows.length > 0 ? dataRows : null;
}

function generateReport(dataRows, fileName) {
  const now = new Date();
  const totalKwh = dataRows.reduce((a, r) => a + r.cons, 0);
  const co2Kg = totalKwh * EMISSION_FACTOR;
  const avgPf = dataRows.reduce((a, r) => a + r.pf, 0) / dataRows.length;
  const blockMap = {};
  dataRows.forEach(r => { blockMap[r.block] = (blockMap[r.block] || 0) + r.cons; });
  const blocks = Object.entries(blockMap).sort((a, b) => b[1] - a[1]);
  const topConsumer = blocks[0];
  const lowestConsumer = blocks[blocks.length - 1];

  // Sustainability score based on PF, diversity, and efficiency
  const pfScore = Math.min(avgPf * 100, 100);
  const diversityScore = Math.min(blocks.length * 12, 100);
  const efficiencyScore = topConsumer ? Math.max(0, 100 - (topConsumer[1] / totalKwh) * 100) : 50;
  const sustainScore = Math.round((pfScore * 0.4 + diversityScore * 0.3 + efficiencyScore * 0.3));

  // Date extraction for period
  const dates = dataRows.map(r => r.time).filter(t => t).sort();
  const period = dates.length > 1 ? `${dates[0]} — ${dates[dates.length - 1]}` : (dates[0] || now.toLocaleDateString());

  // Anomalies: blocks consuming > 1.5x the average
  const avgPerBlock = totalKwh / (blocks.length || 1);
  const anomalies = blocks.filter(([, v]) => v > avgPerBlock * 1.5);

  // Recommendations
  const recs = [];
  if (anomalies.length > 0) {
    anomalies.forEach(([name]) => recs.push({ type: 'warning', text: `${name} is consuming significantly above average. Consider an energy audit.` }));
  }
  if (avgPf < 0.9) recs.push({ type: 'warning', text: `Average Power Factor is ${(avgPf).toFixed(2)} — below the 0.90 benchmark. Install capacitor banks.` });
  if (co2Kg > 500) recs.push({ type: 'info', text: `CO₂ emissions are ${(co2Kg).toFixed(0)} kg. Consider solar panel installation to offset.` });
  if (blocks.length >= 3 && topConsumer[1] / totalKwh > 0.4) {
    recs.push({ type: 'critical', text: `${topConsumer[0]} accounts for ${((topConsumer[1] / totalKwh) * 100).toFixed(0)}% of total load — high concentration risk.` });
  }
  if (recs.length === 0) recs.push({ type: 'success', text: 'All metrics are within optimal ranges. Maintain current operations.' });

  const gradeInfo = gradeFromScore(sustainScore);

  return {
    id: `RPT-${Date.now().toString(36).toUpperCase()}`,
    fileName,
    generatedAt: now.toLocaleString(),
    period,
    totalKwh: totalKwh.toFixed(1),
    co2Kg: co2Kg.toFixed(1),
    co2Tonnes: (co2Kg / 1000).toFixed(3),
    avgPf: (avgPf).toFixed(2),
    blocks,
    topConsumer,
    lowestConsumer,
    sustainScore,
    gradeInfo,
    anomalies,
    recs,
    dataPoints: dataRows.length,
    estimatedCost: (totalKwh * 8.5).toFixed(0), // ₹8.5/kWh avg Indian tariff
    treesNeeded: Math.ceil(co2Kg / 21), // 1 tree absorbs ~21 kg CO2/year
  };
}

export default function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [activeReport, setActiveReport] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileRef = useRef(null);

  const handleUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setIsProcessing(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = parseCSV(ev.target.result);
      if (!data) {
        alert('Could not parse CSV. Ensure it has headers and consumption data.');
        setIsProcessing(false);
        e.target.value = '';
        return;
      }
      const report = generateReport(data, file.name);
      setReports(prev => [report, ...prev]);
      setActiveReport(report);
      setIsProcessing(false);
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const deleteReport = (id) => {
    setReports(prev => prev.filter(r => r.id !== id));
    if (activeReport?.id === id) setActiveReport(null);
  };

  return (
    <div className="space-y-8 max-w-[1400px] mx-auto">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-emerald-600 text-[10px] font-black uppercase tracking-[0.2em]">
            <span>Dashboard</span><ChevronRight size={10} /><span>Reports Hub</span>
          </div>
          <h1 className="text-4xl lg:text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none">
            Reports <span className="text-emerald-600">Hub</span>
          </h1>
          <p className="text-slate-400 font-bold text-sm max-w-lg">
            Generate comprehensive sustainability reports from your meter data. Every report is computed from your uploads — zero pre-loaded data.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <input type="file" ref={fileRef} onChange={handleUpload} accept=".csv" className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={isProcessing}
            className="flex items-center gap-3 px-8 py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-[11px] uppercase tracking-widest shadow-xl shadow-emerald-600/30 transition-all disabled:opacity-50"
          >
            {isProcessing ? <Activity className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {isProcessing ? 'Generating Report...' : 'Upload CSV to Generate'}
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* EMPTY STATE */}
        {reports.length === 0 && !isProcessing && (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center justify-center py-20 text-center space-y-8"
          >
            <div className="relative">
              <div className="w-28 h-28 bg-emerald-50 rounded-[40px] flex items-center justify-center border-4 border-emerald-100/50">
                <BarChart3 size={48} className="text-emerald-300" />
              </div>
              <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-white rounded-xl border-2 border-emerald-100 flex items-center justify-center shadow-lg">
                <FileText size={18} className="text-emerald-500" />
              </div>
            </div>
            <div className="space-y-3 max-w-md">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">No Reports Yet</h2>
              <p className="text-slate-400 font-medium text-sm leading-relaxed">
                Upload a CSV file containing your campus energy meter data to generate a full sustainability report with carbon emissions, efficiency grades, and actionable recommendations.
              </p>
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              className="px-8 py-4 bg-white border-2 border-dashed border-emerald-200 hover:border-emerald-400 rounded-2xl text-emerald-600 font-black text-xs uppercase tracking-widest transition-all hover:shadow-lg group"
            >
              <span className="flex items-center gap-3">
                <Upload size={16} className="group-hover:scale-110 transition-transform" />
                Upload Your First CSV
              </span>
            </button>
          </motion.div>
        )}

        {/* PROCESSING STATE */}
        {isProcessing && reports.length === 0 && (
          <motion.div
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center justify-center py-20"
          >
            <div className="bg-white p-12 rounded-[32px] border border-slate-100 shadow-xl text-center space-y-6 max-w-sm">
              <div className="w-14 h-14 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <div>
                <h3 className="text-lg font-black text-slate-900 tracking-tight">Analyzing Data...</h3>
                <p className="text-slate-400 text-xs font-medium mt-1">Computing emissions, grades, and recommendations</p>
              </div>
            </div>
          </motion.div>
        )}

        {/* REPORTS DASHBOARD */}
        {reports.length > 0 && (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {/* Report List + Active Report */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

              {/* REPORT LIST SIDEBAR */}
              <div className="lg:col-span-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Generated Reports ({reports.length})</h3>
                </div>
                <div className="space-y-3 max-h-[700px] overflow-y-auto pr-2">
                  {reports.map((r) => (
                    <motion.div
                      key={r.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className={`bg-white rounded-2xl p-5 border-2 cursor-pointer transition-all group hover:shadow-lg ${
                        activeReport?.id === r.id ? 'border-emerald-500 shadow-xl shadow-emerald-500/10' : 'border-slate-50 hover:border-emerald-200'
                      }`}
                      onClick={() => setActiveReport(r)}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${r.gradeInfo.bg}`}>
                            <span className={`text-lg font-black ${r.gradeInfo.color}`}>{r.gradeInfo.grade}</span>
                          </div>
                          <div>
                            <p className="text-xs font-black text-slate-800 truncate max-w-[180px]">{r.fileName}</p>
                            <p className="text-[10px] text-slate-400 font-bold">{r.id}</p>
                          </div>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteReport(r.id); }}
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-rose-50 text-slate-300 hover:text-rose-500 transition-all"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">kWh</p>
                          <p className="text-xs font-black text-slate-700">{r.totalKwh}</p>
                        </div>
                        <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">CO₂</p>
                          <p className="text-xs font-black text-slate-700">{r.co2Kg} kg</p>
                        </div>
                        <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Score</p>
                          <p className={`text-xs font-black ${r.gradeInfo.color}`}>{r.sustainScore}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-3 text-[9px] text-slate-400 font-bold">
                        <Clock size={10} /> {r.generatedAt}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* ACTIVE REPORT DETAIL */}
              <div className="lg:col-span-8">
                {activeReport ? (
                  <ReportDetail report={activeReport} />
                ) : (
                  <div className="bg-white rounded-[32px] border-2 border-dashed border-slate-100 p-20 text-center flex flex-col items-center justify-center h-full">
                    <Eye size={40} className="text-slate-200 mb-4" />
                    <p className="text-slate-400 font-bold text-sm">Select a report to view details</p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ReportDetail({ report }) {
  const r = report;

  return (
    <motion.div
      key={r.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Hero Card */}
      <div className="bg-slate-900 rounded-[32px] p-8 lg:p-10 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-60 h-60 bg-emerald-500/10 blur-[80px] rounded-full" />
        <div className="relative z-10 flex flex-col md:flex-row justify-between gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <FileText size={16} className="text-emerald-400" />
              <span className="text-emerald-400 text-[10px] font-black uppercase tracking-[0.2em]">{r.id}</span>
            </div>
            <h2 className="text-2xl lg:text-3xl font-black text-white tracking-tight">Sustainability Report</h2>
            <p className="text-slate-500 text-xs font-bold">Source: {r.fileName} · {r.dataPoints} data points · Period: {r.period}</p>
            <div className="flex gap-8 pt-4 border-t border-white/10">
              <div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">Total Energy</p>
                <p className="text-2xl font-black text-white">{r.totalKwh} <span className="text-xs text-slate-500">kWh</span></p>
              </div>
              <div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">CO₂ Emitted</p>
                <p className="text-2xl font-black text-white">{r.co2Kg} <span className="text-xs text-slate-500">kg</span></p>
              </div>
              <div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">Est. Cost</p>
                <p className="text-2xl font-black text-white">₹{Number(r.estimatedCost).toLocaleString('en-IN')}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className={`w-24 h-24 rounded-[28px] ${r.gradeInfo.bg} flex items-center justify-center border-4 border-white/10`}>
              <span className={`text-4xl font-black ${r.gradeInfo.color}`}>{r.gradeInfo.grade}</span>
            </div>
            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mt-3">Sustainability Grade</p>
            <p className="text-lg font-black text-white">{r.sustainScore}/100</p>
          </div>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Avg Power Factor', value: r.avgPf, icon: Activity, color: parseFloat(r.avgPf) >= 0.9 ? 'emerald' : 'amber' },
          { label: 'Zones Analyzed', value: r.blocks.length, icon: Building2, color: 'blue' },
          { label: 'Anomalies', value: r.anomalies.length, icon: AlertTriangle, color: r.anomalies.length > 0 ? 'rose' : 'emerald' },
          { label: 'Trees to Offset', value: r.treesNeeded, icon: Leaf, color: 'emerald' },
        ].map((m, i) => (
          <div key={i} className={`bg-white rounded-2xl p-5 border-2 border-slate-50 shadow-sm border-l-4 border-l-${m.color}-500`}>
            <div className="flex items-center gap-2 mb-2">
              <m.icon size={14} className={`text-${m.color}-500`} />
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{m.label}</p>
            </div>
            <p className="text-2xl font-black text-slate-900">{m.value}</p>
          </div>
        ))}
      </div>

      {/* Zone Breakdown */}
      <div className="bg-white rounded-[28px] border-2 border-slate-50 p-6 lg:p-8 shadow-sm">
        <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider mb-6 flex items-center gap-2">
          <PieChart size={16} className="text-emerald-500" /> Zone-wise Consumption Breakdown
        </h3>
        <div className="space-y-3">
          {r.blocks.map(([name, kwh], i) => {
            const pct = ((kwh / parseFloat(r.totalKwh)) * 100).toFixed(1);
            const isAnomaly = r.anomalies.some(([n]) => n === name);
            return (
              <div key={i} className={`flex items-center gap-4 p-3 rounded-xl transition-all ${isAnomaly ? 'bg-rose-50 border border-rose-100' : 'hover:bg-slate-50'}`}>
                <span className="text-xs font-black text-slate-300 w-6 text-right">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-xs font-black text-slate-700 truncate flex items-center gap-2">
                      {name}
                      {isAnomaly && <AlertTriangle size={12} className="text-rose-500 shrink-0" />}
                    </span>
                    <span className="text-xs font-black text-slate-500 shrink-0 ml-2">{kwh.toFixed(1)} kWh ({pct}%)</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.8, delay: i * 0.1 }}
                      className={`h-full rounded-full ${isAnomaly ? 'bg-rose-500' : 'bg-emerald-500'}`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recommendations */}
      <div className="bg-white rounded-[28px] border-2 border-slate-50 p-6 lg:p-8 shadow-sm">
        <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider mb-6 flex items-center gap-2">
          <Zap size={16} className="text-amber-500" /> Recommendations
        </h3>
        <div className="space-y-3">
          {r.recs.map((rec, i) => {
            const icons = { warning: AlertTriangle, critical: AlertTriangle, info: Zap, success: CheckCircle2 };
            const colors = { warning: 'amber', critical: 'rose', info: 'blue', success: 'emerald' };
            const Icon = icons[rec.type] || Zap;
            const clr = colors[rec.type] || 'slate';
            return (
              <div key={i} className={`flex items-start gap-4 p-4 rounded-xl bg-${clr}-50 border border-${clr}-100`}>
                <div className={`w-8 h-8 rounded-lg bg-${clr}-100 flex items-center justify-center shrink-0 mt-0.5`}>
                  <Icon size={14} className={`text-${clr}-600`} />
                </div>
                <p className="text-xs font-bold text-slate-700 leading-relaxed">{rec.text}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Environmental Impact */}
      <div className="bg-emerald-800 rounded-[28px] p-8 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-40 h-40 bg-emerald-500/20 blur-[60px] rounded-full" />
        <h3 className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300 mb-6">Environmental Impact Summary</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative z-10">
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-300/60 mb-1">Carbon Footprint</p>
            <p className="text-3xl font-black">{r.co2Tonnes} <span className="text-sm text-emerald-300">tCO₂e</span></p>
          </div>
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-300/60 mb-1">Trees Required to Offset</p>
            <p className="text-3xl font-black">{r.treesNeeded} <span className="text-sm text-emerald-300">saplings/yr</span></p>
          </div>
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-300/60 mb-1">Equivalent Car Travel</p>
            <p className="text-3xl font-black">{Math.round(parseFloat(r.co2Kg) * 3.9)} <span className="text-sm text-emerald-300">km</span></p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

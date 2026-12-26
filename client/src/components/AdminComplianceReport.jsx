import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowLeft, Download, Printer, CheckCircle2, XCircle, AlertTriangle, 
  Search, Users, Building, Calendar, Phone, MapPin, 
  Baby, GraduationCap, Wheat, Landmark, Activity, Home, HardHat, FileSpreadsheet, RefreshCw
} from 'lucide-react';
import { API } from '../api';
import { DISTRICT_BLOCKS, MONTHS_LIST, getPanchayatsForBlock, getCurrentMonthString } from '../constants';
import { exportComplianceToExcelClient, exportOfficerMonthlyComplianceExcel } from '../utils/clientExcelExport';

const facilityLabels = [
  { key: 'anganwadi', name: 'आंगनबाड़ी' },
  { key: 'school', name: 'शाला' },
  { key: 'hostel', name: 'छात्रावास' },
  { key: 'pds', name: 'PDS' },
  { key: 'chaupal', name: 'ग्राम चौपाल' },
  { key: 'health', name: 'स्वास्थ्य' },
  { key: 'awas', name: 'पीएम आवास' },
  { key: 'nirman', name: 'निर्माण' }
];

export default function AdminComplianceReport({ officer, onBack }) {
  const isBlockAdmin = officer?.role === 'block_admin';
  const lockedBlock = isBlockAdmin ? (officer?.block || 'फरसगांव') : null;
  const [selectedBlock, setSelectedBlock] = useState(lockedBlock || 'फरसगांव');
  const [selectedPanchayat, setSelectedPanchayat] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(() => officer?.selectedMonth || getCurrentMonthString());
  const [activeListTab, setActiveListTab] = useState('all'); // 'all' | 'completed' | 'pending' | 'monthly'
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState(null);
  const [monthlyOfficerData, setMonthlyOfficerData] = useState(null);
  const [monthlyOfficerLoading, setMonthlyOfficerLoading] = useState(false);

  useEffect(() => {
    fetchReport(false);
    if (activeListTab === 'monthly') {
      fetchMonthlyOfficerReport(false);
    }
  }, [selectedBlock, selectedMonth]);

  useEffect(() => {
    if (activeListTab === 'monthly') {
      fetchMonthlyOfficerReport(false);
    }
  }, [activeListTab]);

  const fetchMonthlyOfficerReport = async (forceRefresh = false) => {
    setMonthlyOfficerLoading(true);
    try {
      const effectiveBlock = lockedBlock || selectedBlock;
      const data = await API.getMonthlyGoswaraSummary({
        block: effectiveBlock
      }, { forceRefresh });
      setMonthlyOfficerData(data);
    } catch (err) {
      console.error('Failed to load officer monthwise report:', err);
    } finally {
      setMonthlyOfficerLoading(false);
    }
  };

  const fetchReport = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const effectiveBlock = lockedBlock || selectedBlock;
      const data = await API.getComplianceReport({
        block: effectiveBlock,
        month: selectedMonth
      }, { forceRefresh });
      setReportData(data);
    } catch (err) {
      console.error('Failed to load compliance report:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleExportExcel = async () => {
    const effectiveBlock = lockedBlock || selectedBlock;
    try {
      if (activeListTab === 'monthly') {
        await exportOfficerMonthlyComplianceExcel(monthlyOfficerData, {
          block: effectiveBlock
        });
      } else {
        await exportComplianceToExcelClient({
          block: effectiveBlock,
          month: selectedMonth
        });
      }
    } catch (err) {
      console.warn('Client compliance excel export fallback to server:', err);
      const url = API.getComplianceExcelUrl({
        block: effectiveBlock,
        month: selectedMonth
      });
      window.open(url, '_blank');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const summary = reportData?.summary || {
    totalOfficers: 0,
    completedCount: 0,
    pendingCount: 0,
    completionRate: 0,
    totalInspections: 0,
    typeStats: {}
  };

  // Filtered monthly officers list for Officer × All Months view
  const displayedMonthlyOfficers = useMemo(() => {
    let list = monthlyOfficerData?.officerStats || [];
    if (selectedPanchayat) {
      list = list.filter(off =>
        off.panchayat === selectedPanchayat ||
        (off.panchayats && off.panchayats.includes(selectedPanchayat))
      );
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(off =>
      (off.name && off.name.toLowerCase().includes(q)) ||
      (off.designation && off.designation.toLowerCase().includes(q)) ||
      (off.panchayat && off.panchayat.toLowerCase().includes(q)) ||
      (off.mobile && off.mobile.includes(q)) ||
      (off.block && off.block.toLowerCase().includes(q))
    );
  }, [monthlyOfficerData, selectedPanchayat, searchQuery]);

  // Filtered officers list based on activeListTab and searchQuery
  const displayedOfficers = useMemo(() => {
    if (!reportData) return [];
    let list = [];
    if (activeListTab === 'completed') {
      list = reportData.completedList || [];
    } else if (activeListTab === 'pending') {
      list = reportData.pendingList || [];
    } else {
      list = reportData.allOfficers || [];
    }

    if (selectedPanchayat) {
      list = list.filter(off => off.panchayat === selectedPanchayat || (off.panchayats && off.panchayats.includes(selectedPanchayat)));
    }

    if (!searchQuery.trim()) return list;

    const q = searchQuery.toLowerCase().trim();
    return list.filter(off => 
      (off.name && off.name.toLowerCase().includes(q)) ||
      (off.designation && off.designation.toLowerCase().includes(q)) ||
      (off.panchayat && off.panchayat.toLowerCase().includes(q)) ||
      (off.mobile && off.mobile.includes(q)) ||
      (off.block && off.block.toLowerCase().includes(q))
    );
  }, [reportData, activeListTab, selectedPanchayat, searchQuery]);


  return (
    <div className="max-w-6xl mx-auto space-y-5 mb-16">
      
      {/* 1. Header with Centered Title & Action Buttons */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl shadow-sm border border-slate-200 no-print">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={onBack}
            className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 transition shrink-0"
            title="वापस डैशबोर्ड"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 text-center px-2">
            <h1 className="text-base sm:text-lg md:text-xl font-black text-slate-900 tracking-tight leading-tight">
              माहवार निरीक्षण अनुपालन एवं समीक्षा प्रतिवेदन
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-600 font-semibold mt-0.5">
              जिला कोण्डागांव (छ०ग०) • नोडल अधिकारियों द्वारा मासिक निरीक्षण एवं अनुपालन स्थिति
            </p>
          </div>

          <button
            onClick={() => {
              fetchReport(true);
              if (activeListTab === 'monthly') fetchMonthlyOfficerReport(true);
            }}
            className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold py-2 px-3 rounded-xl shadow-sm flex items-center gap-1.5 transition shrink-0"
            title="डेटा रिफ्रेश करें"
          >
            <RefreshCw className={`w-4 h-4 ${(loading || monthlyOfficerLoading) ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">रिफ्रेश</span>
          </button>
        </div>
      </div>

      {/* 3. KPI Summary Indicators (Image 2) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* Total Officers */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">कुल नियुक्त नोडल</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{summary.totalOfficers}</span>
            <span className="text-[10px] text-slate-500 font-medium">अधिकारी</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-1 truncate">
            {selectedBlock === 'सभी विकासखण्ड' ? 'समस्त 5 ब्लॉक' : selectedBlock}
          </p>
        </div>

        {/* Completed Inspections Count */}
        <div className="bg-emerald-50/70 p-3.5 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-800">निरीक्षण पूर्ण</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-emerald-700">{summary.completedCount}</span>
            <span className="text-[10px] text-emerald-800 font-bold">({summary.completionRate}%)</span>
          </div>
          <p className="text-[10px] text-emerald-600 mt-1">
            सफलतापूर्वक निरीक्षण पूर्ण
          </p>
        </div>

        {/* Pending Inspections Count */}
        <div className="bg-amber-50/70 p-3.5 rounded-2xl border border-amber-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-900">निरीक्षण लंबित</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-amber-700">{summary.pendingCount}</span>
            <span className="text-[10px] text-amber-800 font-bold">
              ({summary.totalOfficers ? Math.round((summary.pendingCount / summary.totalOfficers) * 100) : 0}%)
            </span>
          </div>
          <p className="text-[10px] text-amber-700 mt-1">
            प्रविष्टि अप्राप्त / शेष
          </p>
        </div>

        {/* Total Inspections Conducted */}
        <div className="bg-blue-50/70 p-3.5 rounded-2xl border border-blue-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-900">कुल निरीक्षण प्रविष्टियां</span>
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-blue-700">{summary.totalInspections}</span>
            <span className="text-[10px] text-blue-800 font-bold">संस्थाएं</span>
          </div>
          <p className="text-[10px] text-blue-600 mt-1">
            8 श्रेणियों में कुल जांच
          </p>
        </div>

        {/* Progress % */}
        <div className="bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-200 shadow-sm col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-indigo-900">विकासखण्ड प्रगति दर</span>
            <span className="text-xs font-black text-indigo-700">{summary.completionRate}%</span>
          </div>
          <div className="w-full bg-indigo-200/60 rounded-full h-2.5 mt-3 overflow-hidden">
            <div 
              className="bg-indigo-600 h-2.5 rounded-full transition-all duration-500" 
              style={{ width: `${Math.min(100, summary.completionRate || 0)}%` }}
            />
          </div>
          <p className="text-[10px] text-indigo-600 mt-2 font-medium">
            माह {selectedMonth} की प्रगति
          </p>
        </div>
      </div>

      {/* 4. Search & Filter Options */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200 no-print space-y-3">
        <div className="flex items-center justify-between">
          <span className="bg-amber-100 text-amber-950 border border-amber-300 font-bold px-2 py-0.5 rounded text-[11px] flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-amber-700" />
            <span>खोज एवं फ़िल्टर विकल्प (Search Options)</span>
          </span>
          {((!isBlockAdmin && selectedBlock !== 'सभी विकासखण्ड') || selectedPanchayat || searchQuery) && (
            <button
              onClick={() => {
                if (!isBlockAdmin) setSelectedBlock('सभी विकासखण्ड');
                setSelectedPanchayat('');
                setSearchQuery('');
              }}
              className="text-xs text-rose-600 hover:underline font-bold"
            >
              फ़िल्टर रीसेट करें
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Building className="w-3.5 h-3.5 text-blue-600" />
              <span>विकासखण्ड (Block){isBlockAdmin ? ' 🔒' : ''}</span>
            </label>
            <select
              value={lockedBlock || selectedBlock}
              disabled={isBlockAdmin}
              onChange={e => {
                if (isBlockAdmin) return;
                setSelectedBlock(e.target.value);
                setSelectedPanchayat('');
              }}
              className={`w-full p-2.5 border border-slate-300 rounded-xl text-slate-800 font-semibold text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none ${isBlockAdmin ? 'bg-slate-100 cursor-not-allowed' : 'bg-white'}`}
            >
              {!isBlockAdmin && <option value="सभी विकासखण्ड">-- सभी विकासखण्ड --</option>}
              {(isBlockAdmin ? [lockedBlock] : DISTRICT_BLOCKS).map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-red-600" />
              <span>ग्राम पंचायत</span>
            </label>
            <select
              value={selectedPanchayat}
              onChange={e => setSelectedPanchayat(e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-xl bg-white text-slate-800 font-semibold text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="">-- सभी ग्राम पंचायतें --</option>
              {getPanchayatsForBlock(selectedBlock).map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>माह का चयन करें (Month Filter)</span>
            </label>
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-xl bg-white text-slate-800 font-semibold text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {MONTHS_LIST.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Search className="w-3.5 h-3.5 text-emerald-600" />
              <span>अधिकारी त्वरित खोज</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="नाम, पदनाम, मोबाइल नं..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full p-2.5 pl-8 border border-slate-300 rounded-xl bg-white text-slate-800 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Printable Official Header (Shown ONLY during print / PDF) */}
      <div className="hidden print:block text-center border-b-2 border-black pb-3 mb-4">
        {/* Chhattisgarh Shashan Mono */}
        <div className="flex justify-center mb-1.5">
          <img src="/cg_logo.svg" alt="छत्तीसगढ़ शासन मोनो" className="w-16 h-16 object-contain" />
        </div>
        {/* Karyalay Collector Jila Kondagaon */}
        <h1 className="text-xl font-black text-black tracking-tight leading-tight">
          कार्यालय कलेक्टर, जिला-कोण्डागांव (छ०ग०)
        </h1>
        {/* Mahawar Nirikshan Anupalan evam Samiksha Prativedan */}
        <h2 className="text-sm font-bold text-black mt-1">
          माहवार निरीक्षण अनुपालन एवं समीक्षा प्रतिवेदन
        </h2>
        {/* Dinank & Details */}
        <div className="flex justify-between items-center text-xs font-bold text-black mt-2.5 border-t border-black pt-1 px-2">
          <span>विकासखण्ड: <b>{selectedBlock}</b></span>
          <span>समीक्षा माह: <b>{selectedMonth}</b></span>
          <span>दिनांक: <b>{new Date().toLocaleDateString('hi-IN')}</b></span>
        </div>
      </div>

      {/* 5. Filter Tabs: All vs Completed vs Pending */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setActiveListTab('all')}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                activeListTab === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>समस्त नोडल अधिकारी</span>
              <span className="bg-slate-200 text-slate-800 px-1.5 py-0.2 rounded-full text-[10px]">
                {reportData?.allOfficers?.length || 0}
              </span>
            </button>

            <button
              onClick={() => setActiveListTab('completed')}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                activeListTab === 'completed'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-emerald-800 hover:text-emerald-950'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>निरीक्षण पूर्ण करने वाले</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                activeListTab === 'completed' ? 'bg-emerald-800 text-white' : 'bg-emerald-100 text-emerald-800'
              }`}>
                {summary.completedCount}
              </span>
            </button>

            <button
              onClick={() => setActiveListTab('pending')}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                activeListTab === 'pending'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-amber-800 hover:text-amber-950'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>निरीक्षण लंबित (अप्राप्त)</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                activeListTab === 'pending' ? 'bg-amber-800 text-white' : 'bg-amber-100 text-amber-800'
              }`}>
                {summary.pendingCount}
              </span>
            </button>

            <button
              onClick={() => setActiveListTab('monthly')}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                activeListTab === 'monthly'
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'text-indigo-800 hover:bg-indigo-950'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>माहवार नोडल अधिकारीवार</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-500 font-medium mr-1 hidden sm:inline">
              प्रदर्शित: <b className="text-slate-800">{activeListTab === 'monthly' ? displayedMonthlyOfficers.length : displayedOfficers.length}</b>
            </span>

            <button
              onClick={handleExportExcel}
              disabled={loading || monthlyOfficerLoading}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold py-2 px-3 rounded-xl shadow-sm flex items-center gap-1.5 transition whitespace-nowrap"
              title="अनुपालन रिपोर्ट एक्सेल डाउनलोड करें"
            >
              <Download className="w-4 h-4" />
              <span>एक्सेल रिपोर्ट (.xlsx)</span>
            </button>

            <button
              onClick={handlePrint}
              className="bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold py-2 px-3 rounded-xl shadow-sm flex items-center gap-1.5 transition whitespace-nowrap"
              title="प्रिंट या पीडीएफ बनाएं"
            >
              <Printer className="w-4 h-4" />
              <span>प्रिंट / PDF</span>
            </button>
          </div>
        </div>

        {/* 6. Officers Compliance Table (Single-month OR Month-wise Matrix) */}
        <div className="overflow-x-auto">
          {activeListTab === 'monthly' ? (
            monthlyOfficerLoading ? (
              <div className="py-16 text-center text-slate-500">
                <RefreshCw className="w-8 h-8 mx-auto mb-2 animate-spin text-indigo-600" />
                <p className="text-sm font-semibold">नोडल अधिकारीवार माहवार डेटा लोड हो रहा है...</p>
              </div>
            ) : displayedMonthlyOfficers.length === 0 ? (
              <div className="py-16 text-center text-slate-500">
                <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">कोई नोडल अधिकारी नहीं मिला</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border border-slate-200 border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-300 text-slate-900 font-bold">
                    <th className="py-2.5 px-2.5 w-10 text-center border-r border-slate-200">क्र.</th>
                    <th className="py-2.5 px-3 border-r border-slate-200 min-w-[170px]">अधिकारी का नाम एवं पदनाम</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">ग्राम पंचायत</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">विकासखण्ड</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">मोबाइल नं.</th>
                    {(monthlyOfficerData?.months || []).map(m => (
                      <th key={m} className="py-2.5 px-2 text-center border-r border-slate-200 whitespace-nowrap">{m}</th>
                    ))}
                    <th className="py-2.5 px-3 text-center bg-indigo-100 text-indigo-950 font-black">कुल योग</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayedMonthlyOfficers.map((off, idx) => (
                    <tr key={off.officerId || idx} className={off.total === 0 ? 'bg-amber-50/25 hover:bg-amber-50/50' : 'hover:bg-slate-50'}>
                      <td className="py-2.5 px-2.5 text-center text-slate-500 font-semibold border-r border-slate-200">{idx + 1}</td>
                      <td className="py-2.5 px-3 border-r border-slate-200">
                        <div className="font-bold text-slate-900">{off.name}</div>
                        <div className="text-[10px] text-slate-500">{off.designation}</div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800 border-r border-slate-200">{off.panchayat || '-'}</td>
                      <td className="py-2.5 px-3 text-slate-600 border-r border-slate-200 whitespace-nowrap">{off.block || '-'}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap">{off.mobile || '-'}</td>
                      {(monthlyOfficerData?.months || []).map(m => {
                        const v = off.months?.[m] || 0;
                        return (
                          <td
                            key={m}
                            className={`py-2.5 px-2 text-center border-r border-slate-200 ${v > 0 ? 'font-bold text-emerald-800 bg-emerald-50/50' : 'text-slate-400'}`}
                          >
                            {v}
                          </td>
                        );
                      })}
                      <td className={`py-2.5 px-3 text-center font-black ${off.total > 0 ? 'bg-indigo-50 text-indigo-950' : 'text-slate-400'}`}>
                        {off.total || 0}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-900 text-white font-black text-xs sm:text-sm">
                    <td colSpan={5} className="py-2.5 px-3 text-center">महायोग ({displayedMonthlyOfficers.length} नोडल अधिकारी)</td>
                    {(monthlyOfficerData?.months || []).map(m => (
                      <td key={m} className="py-2.5 px-2 text-center">
                        {displayedMonthlyOfficers.reduce((s, o) => s + (o.months?.[m] || 0), 0)}
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-center bg-indigo-700">
                      {displayedMonthlyOfficers.reduce((s, o) => s + (o.total || 0), 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            )
          ) : loading ? (
            <div className="py-16 text-center text-slate-500">
              <RefreshCw className="w-8 h-8 mx-auto mb-2 animate-spin text-blue-600" />
              <p className="text-sm font-semibold">विकासखण्ड एवं माहवार अनुपालन डाटा लोड हो रहा है...</p>
            </div>
          ) : displayedOfficers.length === 0 ? (
            <div className="py-16 text-center text-slate-500">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">कोई रिकॉर्ड नहीं मिला</p>
              <p className="text-xs text-slate-400 mt-1">चयनित फिल्टर अथवा खोज शब्द के अनुरूप कोई अधिकारी उपलब्ध नहीं है।</p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <table className="hidden sm:table w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-3 px-3 w-12 text-center">क्र.</th>
                    <th className="py-3 px-3">अधिकारी का नाम एवं पदनाम</th>
                    <th className="py-3 px-3">आवंटित ग्राम पंचायत</th>
                    <th className="py-3 px-3">विकासखण्ड</th>
                    <th className="py-3 px-3">मोबाइल नंबर</th>
                    <th className="py-3 px-3 text-center">निरीक्षण स्थिति</th>
                    <th className="py-3 px-3">संस्थावार विवरण ({selectedMonth})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedOfficers.map((off, idx) => {
                    const isDone = off.hasInspected;
                    return (
                      <tr 
                        key={off.id || `${off.name}_${idx}`}
                        className={`hover:bg-slate-50/80 transition ${
                          !isDone ? 'bg-amber-50/20' : ''
                        }`}
                      >
                        <td className="py-3 px-3 text-center text-slate-500 font-semibold">{idx + 1}</td>
                        
                        {/* Name & Designation */}
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900">{off.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{off.designation}</div>
                        </td>

                        {/* Panchayat */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1 font-semibold text-slate-800">
                            <MapPin className="w-3 h-3 text-red-500 shrink-0" />
                            <span>{off.panchayat || (off.panchayats ? off.panchayats.join(', ') : '-')}</span>
                          </div>
                        </td>

                        {/* Block */}
                        <td className="py-3 px-3 font-medium text-slate-700">{off.block || '-'}</td>

                        {/* Mobile */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1 text-slate-700 font-mono">
                            <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>{off.mobile || '-'}</span>
                          </div>
                        </td>

                        {/* Inspection Status Badge */}
                        <td className="py-3 px-3 text-center">
                          {isDone ? (
                            <div className="inline-flex flex-col items-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-xs">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>पूर्ण ({off.inspectionCount})</span>
                              </span>
                              <span className="text-[10px] text-emerald-700 font-medium mt-0.5">
                                {off.inspectionCount} निरीक्षण दर्ज
                              </span>
                            </div>
                          ) : (
                            <div className="inline-flex flex-col items-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <XCircle className="w-3.5 h-3.5 text-amber-600" />
                                <span>लंबित</span>
                              </span>
                              <span className="text-[10px] text-amber-700 font-medium mt-0.5">
                                निरीक्षण अप्राप्त
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Facility Breakdown */}
                        <td className="py-3 px-3">
                          {isDone ? (
                            <div className="flex flex-wrap gap-1">
                              {Object.entries(off.typeBreakdown || {}).map(([type, cnt]) => {
                                if (!cnt) return null;
                                const facInfo = facilityLabels.find(f => f.key === type);
                                const label = facInfo ? facInfo.name : type;
                                return (
                                  <span 
                                    key={type} 
                                    className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-semibold"
                                  >
                                    <span>{label}:</span>
                                    <b className="text-blue-700">{cnt}</b>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">
                              माह {selectedMonth} में कोई प्रविष्टि नहीं
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile Card View (Optimized for field smartphones) */}
              <div className="block sm:hidden divide-y divide-slate-100">
                {displayedOfficers.map((off, idx) => {
                  const isDone = off.hasInspected;
                  return (
                    <div 
                      key={off.id || `${off.name}_${idx}`} 
                      className={`p-3.5 space-y-2.5 ${!isDone ? 'bg-amber-50/30' : 'bg-white'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div>
                            <h4 className="font-bold text-slate-900 text-xs leading-snug">{off.name}</h4>
                            <p className="text-[11px] text-slate-500 leading-tight mt-0.5">{off.designation}</p>
                          </div>
                        </div>
                        {isDone ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>पूर्ण ({off.inspectionCount})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                            <XCircle className="w-3 h-3 text-amber-600" />
                            <span>लंबित</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                        <span className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded font-medium">
                          <MapPin className="w-3 h-3 text-red-500 shrink-0" />
                          <b>{off.panchayat || (off.panchayats ? off.panchayats.join(', ') : '-')}</b>
                        </span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">
                          {off.block || '-'}
                        </span>
                        {off.mobile && (
                          <a 
                            href={`tel:${off.mobile}`} 
                            className="flex items-center gap-1 bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded border border-emerald-200 hover:bg-emerald-100 transition"
                            title="कॉल करें"
                          >
                            <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>{off.mobile}</span>
                          </a>
                        )}
                      </div>

                      {isDone ? (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {Object.entries(off.typeBreakdown || {}).map(([type, cnt]) => {
                            if (!cnt) return null;
                            const facInfo = facilityLabels.find(f => f.key === type);
                            return (
                              <span key={type} className="inline-flex items-center gap-1 bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                                <span>{facInfo ? facInfo.name : type}:</span>
                                <b className="text-blue-900">{cnt}</b>
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-[11px] text-amber-800 pt-1">
                          <span className="italic">माह {selectedMonth} में निरीक्षण अप्राप्त</span>
                          {off.mobile && (
                            <a 
                              href={`tel:${off.mobile}`}
                              className="text-[10px] bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-bold px-2 py-1 rounded-md transition flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              <span>स्मरण हेतु कॉल करें</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer info bar */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>
            समीक्षा माह: <b>{selectedMonth}</b> • विकासखण्ड: <b>{selectedBlock}</b>
          </span>
          <span className="font-semibold text-slate-700">
            पूर्ण: {summary.completedCount} • लंबित: {summary.pendingCount} • कुल: {summary.totalOfficers} नोडल अधिकारी
          </span>
        </div>
      </div>
    </div>
  );
}

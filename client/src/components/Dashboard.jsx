import React, { useState, useEffect } from 'react';
import { Baby, GraduationCap, Building, Wheat, Landmark, Activity, Home, FileSpreadsheet, ChevronRight, Clock, PlusCircle, MapPin, CheckCircle, AlertTriangle, ClipboardCheck, Users, UserPlus, RefreshCw, Sliders, HardHat, Database, Key, Lock, X } from 'lucide-react';
import { API } from '../api';
import AdminMasterDataModal from './AdminMasterDataModal';

export default function Dashboard({ officer, onSelectModule, onViewGoswara, onViewDetail, onViewCompliance, onViewOfficers }) {
  const isDistrictAdmin = officer?.role === 'admin' || officer?.id === 'admin';
  const isBlockAdmin = officer?.role === 'block_admin';
  const isAdmin = isDistrictAdmin || isBlockAdmin;
  const [stats, setStats] = useState(null);
  const [recentList, setRecentList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showMasterDataControl, setShowMasterDataControl] = useState(false);
  const [authConfig, setAuthConfig] = useState(() => API.getAdminAuthConfig());
  const [showBlockPwModal, setShowBlockPwModal] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!isAdmin) return undefined;
    API.fetchAdminAuthConfig().then(c => c && setAuthConfig(c)).catch(() => {});
    const onAuthUpdated = (e) => { if (e.detail) setAuthConfig(e.detail); };
    window.addEventListener('admin_auth_updated', onAuthUpdated);
    return () => window.removeEventListener('admin_auth_updated', onAuthUpdated);
  }, [isAdmin]);

  const pendingReqCount = (authConfig?.pendingBlockPasswordRequests || []).filter(r => r.status === 'pending').length;
  const myPendingReq = isBlockAdmin
    ? (authConfig?.pendingBlockPasswordRequests || []).find(r => r.username === officer?.username && r.status === 'pending')
    : null;

  const handleSubmitBlockPwRequest = async (e) => {
    e.preventDefault();
    if (pwForm.next !== pwForm.confirm) {
      setPwMsg({ type: 'error', text: 'नया पासवर्ड और पुष्टि पासवर्ड समान नहीं हैं।' });
      return;
    }
    setPwSubmitting(true);
    setPwMsg({ type: '', text: '' });
    try {
      const res = await API.requestBlockPasswordChange({
        username: officer?.username,
        block: officer?.block,
        currentPassword: pwForm.current,
        newPassword: pwForm.next,
        requestedBy: officer?.name
      });
      if (res.success) {
        setPwMsg({ type: 'success', text: res.message });
        setPwForm({ current: '', next: '', confirm: '' });
        const fresh = await API.fetchAdminAuthConfig();
        if (fresh) setAuthConfig(fresh);
      } else {
        setPwMsg({ type: 'error', text: res.message || 'अनुरोध भेजने में समस्या आई।' });
      }
    } finally {
      setPwSubmitting(false);
    }
  };

  useEffect(() => {
    loadDashboardData(false);
    const handleUpdated = () => {
      loadDashboardData(true);
    };
    window.addEventListener('inspections_updated', handleUpdated);
    window.addEventListener('month_changed', handleUpdated);
    return () => {
      window.removeEventListener('inspections_updated', handleUpdated);
      window.removeEventListener('month_changed', handleUpdated);
    };
  }, [officer, officer?.selectedMonth]);

  const loadDashboardData = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const distAdmin = officer?.role === 'admin' || officer?.id === 'admin';
      const blkAdmin = officer?.role === 'block_admin';
      const data = await API.getGoswaraSummary({
        officerId: (distAdmin || blkAdmin) ? '' : officer?.id,
        block: blkAdmin ? (officer?.block || '') : '',
        month: officer?.selectedMonth || ''
      }, { forceRefresh });
      setStats(data);
      setRecentList(data.recentInspections || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const getTypeCount = (key) => {
    const val = stats?.typeStats?.[key];
    return typeof val === 'object' ? (val?.count ?? val?.total ?? 0) : (val || 0);
  };

  const modules = [
    {
      key: 'anganwadi',
      title: 'आंगनबाड़ी केन्द्र निरीक्षण',
      desc: 'हितग्राही संख्या, पूरक पोषण आहार, राशन वितरण टेबल',
      icon: Baby,
      color: 'from-pink-500 to-rose-600',
      badgeBg: 'bg-pink-50 text-pink-700 border-pink-200',
      countKey: 'anganwadi'
    },
    {
      key: 'school',
      title: 'शाला निरीक्षण / अवलोकन',
      desc: 'शिक्षक/छात्र उपस्थिति, मध्यान्ह भोजन, अकादमिक स्तर',
      icon: GraduationCap,
      color: 'from-blue-600 to-indigo-700',
      badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
      countKey: 'school'
    },
    {
      key: 'hostel',
      title: 'छात्रावास / आश्रम निरीक्षण',
      desc: 'अधीक्षक निवास, कर्मचारी संख्या, सीसीटीवी, आरओ, भोजन',
      icon: Building,
      color: 'from-emerald-600 to-teal-700',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      countKey: 'hostel'
    },
    {
      key: 'pds',
      title: 'शासकीय उचित मूल्य दुकान',
      desc: 'चावल उत्सव, भण्डारण, तौल व गुणवत्ता, हितग्राही चर्चा',
      icon: Wheat,
      color: 'from-amber-600 to-orange-600',
      badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
      countKey: 'pds'
    },
    {
      key: 'chaupal',
      title: 'ग्राम चौपाल निरीक्षण प्रपत्र',
      desc: '21 विभागों एवं कल्याणकारी योजनाओं की ग्राम समीक्षा',
      icon: Landmark,
      color: 'from-purple-600 to-indigo-800',
      badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
      countKey: 'chaupal'
    },
    {
      key: 'health',
      title: 'स्वास्थ्य केन्द्र चेक लिस्ट',
      desc: 'स्टाफ उपस्थिति, 9 जीवनरक्षक दवाएं, प्रसव कक्ष सुविधाएं',
      icon: Activity,
      color: 'from-red-600 to-rose-700',
      badgeBg: 'bg-red-50 text-red-700 border-red-200',
      countKey: 'health'
    },
    {
      key: 'awas',
      title: 'प्रधानमंत्री आवास स्थल निरीक्षण',
      desc: 'किश्त राशि, निर्माण प्रगति स्तर, उपलब्ध निर्माण सामग्री',
      icon: Home,
      color: 'from-cyan-600 to-teal-700',
      badgeBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      countKey: 'awas'
    },
    {
      key: 'nirman',
      title: 'ग्राम पंचायत निर्माण कार्य निरीक्षण',
      desc: 'स्वीकृत कार्य, लागत, भौतिक प्रगति स्तर, गुणवत्ता व CIB बोर्ड स्थिति',
      icon: HardHat,
      color: 'from-amber-600 to-yellow-600',
      badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
      countKey: 'nirman'
    },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-5 mb-16">
      
      {/* Officer Welcome Card */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-slate-700/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] bg-amber-400/20 text-amber-300 font-bold px-2.5 py-0.5 rounded-full border border-amber-400/30 inline-block mb-1.5">
              {isDistrictAdmin ? 'जिला प्रशासन एडमिन' : isBlockAdmin ? `ब्लॉक एडमिन • ${officer?.block}` : 'क्षेत्रीय नोडल अधिकारी'}
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight">
              नमस्ते, {officer?.name || (isAdmin ? 'जिला प्रशासक' : 'अधिकारी महोदय')}
            </h2>
            <p className="text-xs text-blue-200">
              {officer?.designation} • विकासखण्ड: {officer?.block || 'समस्त विकासखण्ड'}
            </p>
            {officer?.panchayats?.length > 0 && (
              <p className="text-[11px] text-slate-300 mt-1 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                <span>आवंटित क्षेत्र: {officer.panchayats.join(', ')}</span>
              </p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {!isAdmin && (
              <button
                onClick={onViewGoswara}
                className="bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs py-2.5 px-3 rounded-xl shadow-md flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
                <span>गोसवारा रिपोर्ट</span>
              </button>
            )}

            <button
              onClick={() => loadDashboardData(true)}
              className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs py-2.5 px-3 rounded-xl shadow-md flex items-center justify-center gap-1.5 transition active:scale-95"
              title="ऑनलाइन डेटा रिफ्रेश करें"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">रिफ्रेश</span>
            </button>
          </div>
        </div>

        {/* Quick counter bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 pt-3 border-t border-white/10 text-center text-xs">
          <div className="bg-white/5 p-2 rounded-xl">
            <span className="text-[10px] text-slate-300 block">कुल निरीक्षण</span>
            <span className="text-base font-bold text-amber-300">{stats?.totalInspections || 0}</span>
          </div>
          <div className="bg-white/5 p-2 rounded-xl">
            <span className="text-[10px] text-slate-300 block">पंचायतें कवर्ड</span>
            <span className="text-base font-bold text-white">{stats?.panchayatStats?.length || 0}</span>
          </div>
          <div className="bg-white/5 p-2 rounded-xl">
            <span className="text-[10px] text-slate-300 block">स्कूल / आंगनबाड़ी</span>
            <span className="text-base font-bold text-emerald-300">
              {getTypeCount('school') + getTypeCount('anganwadi')}
            </span>
          </div>
          <div className="bg-white/5 p-2 rounded-xl">
            <span className="text-[10px] text-slate-300 block">स्वास्थ्य / चौपाल</span>
            <span className="text-base font-bold text-sky-300">
              {getTypeCount('health') + getTypeCount('chaupal')}
            </span>
          </div>
        </div>
      </div>

      {/* Main Section: For Admin -> Management & Reports; For Officer -> 7 Inspection Forms */}
      {isAdmin ? (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <Building className="w-4 h-4 text-blue-700" />
              प्रशासनिक नियंत्रण एवं समीक्षा (Admin Management)
            </h3>
            <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-bold">
              प्रविष्टि फॉर्म केवल नोडल अधिकारियों हेतु आरक्षित
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Nodal Officers Management Card */}
            <div
              onClick={onViewOfficers}
              className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200 hover:border-sky-400 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-700 text-white shadow-md shrink-0 group-hover:scale-105 transition">
                  <Users className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-sky-100 text-sky-800 font-black px-2 py-0.5 rounded">
                      डायरेक्टरी
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-700 transition">
                      {isBlockAdmin ? 'नोडल अधिकारी प्रबंधन (Add / Edit)' : 'नोडल अधिकारी प्रबंधन (Add / Edit / Delete)'}
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {isBlockAdmin
                      ? `विकासखण्ड ${officer?.block} के नोडल अधिकारियों की सूची देखें, नया अधिकारी जोड़ें या विवरण सुधारें।`
                      : 'जिले के समस्त नोडल अधिकारियों की सूची देखें, नया अधिकारी जोड़ें, विवरण सुधारें या हटाएं।'}
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-xl group-hover:bg-blue-600 group-hover:text-white transition">
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>नोडल अधिकारी प्रबंधित करें</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Monthly Compliance Review Card */}
            <div
              onClick={onViewCompliance}
              className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200 hover:border-emerald-400 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-md shrink-0 group-hover:scale-105 transition">
                  <ClipboardCheck className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded">
                      माहवार समीक्षा
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-emerald-700 transition">
                      माहवार निरीक्षण समीक्षा (Compliance Report)
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    देखें किस ब्लॉक में उस माह में कितनों ने निरीक्षण किया और कितनों ने नहीं किया (किए व नहीं किए सूची व एक्सेल)।
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl group-hover:bg-emerald-600 group-hover:text-white transition">
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>समीक्षा रिपोर्ट खोलें</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Consolidated Goswara Reports & Excel Export Card */}
            <div
              onClick={onViewGoswara}
              className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200 hover:border-amber-400 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shrink-0 group-hover:scale-105 transition">
                  <FileSpreadsheet className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-amber-100 text-amber-900 font-black px-2 py-0.5 rounded">
                      समेकित गोसवारा
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-amber-700 transition">
                      गोसवारा रिपोर्ट व एक्सेल
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    जिले के सभी 8 निरीक्षण प्रपत्रों की समेकित रिपोर्ट देखें, प्रिंट करें एवं मल्टी-शीट आधिकारिक एक्सेल (.xlsx) डाउनलोड करें।
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 bg-amber-100 px-3 py-1.5 rounded-xl group-hover:bg-amber-500 group-hover:text-slate-950 transition">
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>गोसवारा रिपोर्ट खोलें</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Master Data Management Card (District Admin Only) */}
            {isDistrictAdmin && (
            <div
              onClick={() => setShowMasterDataControl(true)}
              className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-indigo-200 hover:border-indigo-500 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-700 text-white shadow-md shrink-0 group-hover:scale-105 transition">
                  <Database className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] bg-indigo-100 text-indigo-900 font-black px-2 py-0.5 rounded">
                      मास्टर डेटा
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-indigo-700 transition">
                      मास्टर डेटा प्रबंधन
                    </h4>
                    {pendingReqCount > 0 && (
                      <span className="text-[10px] bg-red-600 text-white font-black px-2 py-0.5 rounded-full animate-pulse">
                        {pendingReqCount} पासवर्ड अनुरोध लंबित
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    शाला/छात्रावास मास्टर डेटा, फ़ील्ड नियंत्रण, जिला एडमिन पासवर्ड बदलाव एवं ब्लॉक पासवर्ड अनुमोदन।
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl group-hover:bg-indigo-600 group-hover:text-white transition">
                    <Database className="w-3.5 h-3.5" />
                    <span>मास्टर डेटा खोलें</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* 4b. Block Admin Password Change Request Card (Requires District Admin Approval) */}
            {isBlockAdmin && (
            <div
              onClick={() => { setPwMsg({ type: '', text: '' }); setShowBlockPwModal(true); }}
              className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-purple-200 hover:border-purple-500 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-700 text-white shadow-md shrink-0 group-hover:scale-105 transition">
                  <Key className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] bg-purple-100 text-purple-900 font-black px-2 py-0.5 rounded">
                      सुरक्षा
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-purple-700 transition">
                      पासवर्ड बदलाव अनुरोध
                    </h4>
                    {myPendingReq && (
                      <span className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 font-bold px-2 py-0.5 rounded-full">
                        अनुमोदन लंबित
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    विकासखण्ड {officer?.block} एडमिन पासवर्ड बदलने का अनुरोध भेजें। जिला एडमिन के अनुमोदन के बाद ही नया पासवर्ड लागू होगा।
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 bg-purple-50 px-3 py-1.5 rounded-xl group-hover:bg-purple-600 group-hover:text-white transition">
                    <Lock className="w-3.5 h-3.5" />
                    <span>पासवर्ड बदलाव अनुरोध भेजें</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Section Title for Nodal Officers */}
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              निरीक्षण प्रपत्र चुनें (Select Form)
            </h3>
            <span className="text-[11px] text-slate-500 font-medium">8 श्रेणियां उपलब्ध</span>
          </div>

          {/* 8 Inspection Modules Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {modules.map(mod => {
              const count = getTypeCount(mod.countKey);
              return (
                <div
                  key={mod.key}
                  onClick={() => onSelectModule(mod.key)}
                  className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 hover:border-slate-300 hover:shadow-md cursor-pointer transition flex items-start justify-between gap-3 group relative overflow-hidden active:scale-[0.99]"
                >
                  <div className="flex items-start gap-3">
                    <div className={`p-3 rounded-2xl bg-gradient-to-br ${mod.color} text-white shadow-md shrink-0 group-hover:scale-105 transition`}>
                      <mod.icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition">
                        {mod.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                        {mod.desc}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${mod.badgeBg}`}>
                          दर्ज: {count}
                        </span>
                        <span className="text-[10px] text-blue-600 font-semibold flex items-center gap-0.5 hover:underline">
                          नया फॉर्म भरें <PlusCircle className="w-3 h-3 inline" />
                        </span>
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-slate-600 shrink-0 self-center transition" />
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Admin Master Data Management & Field Control Modal */}
      <AdminMasterDataModal
        isOpen={showMasterDataControl}
        onClose={() => {
          setShowMasterDataControl(false);
          if (isAdmin) API.fetchAdminAuthConfig().then(c => c && setAuthConfig(c)).catch(() => {});
        }}
      />

      {/* Block Admin Password Change Request Modal */}
      {isBlockAdmin && showBlockPwModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="bg-gradient-to-r from-purple-800 to-indigo-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="text-sm font-bold">ब्लॉक एडमिन पासवर्ड बदलाव अनुरोध</h3>
                  <p className="text-[11px] text-purple-200">विकासखण्ड: {officer?.block} (@{officer?.username})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockPwModal(false)}
                className="p-1 hover:bg-white/20 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitBlockPwRequest} className="p-4 space-y-3 text-xs">
              <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-xl p-2.5 text-[11px] font-medium">
                🔒 सुरक्षा नियम: नया पासवर्ड तभी सक्रिय होगा जब <strong>जिला एडमिन (admin)</strong> मास्टर डेटा प्रबंधन से इसे <strong>अनुमोदित (Approve)</strong> करेंगे। तब तक आपका पुराना पासवर्ड ही काम करेगा।
              </div>

              {myPendingReq && (
                <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl p-2.5 text-[11px] font-semibold">
                  ⏳ आपका पिछला अनुरोध ({myPendingReq.requestedAt ? new Date(myPendingReq.requestedAt).toLocaleString('hi-IN') : ''}) जिला एडमिन के अनुमोदन हेतु लंबित है। नया अनुरोध भेजने पर पिछला अनुरोध अपडेट हो जाएगा।
                </div>
              )}

              {pwMsg.text && (
                <div className={`rounded-xl p-2.5 text-[11px] font-bold border ${
                  pwMsg.type === 'error'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}>
                  {pwMsg.text}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">वर्तमान पासवर्ड *</label>
                <input
                  type="password"
                  required
                  value={pwForm.current}
                  onChange={e => setPwForm({ ...pwForm, current: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">नया पासवर्ड (न्यूनतम 6 अक्षर) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.next}
                  onChange={e => setPwForm({ ...pwForm, next: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">नया पासवर्ड पुष्टि करें *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.confirm}
                  onChange={e => setPwForm({ ...pwForm, confirm: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowBlockPwModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  बंद करें
                </button>
                <button
                  type="submit"
                  disabled={pwSubmitting}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white font-bold shadow"
                >
                  {pwSubmitting ? 'भेजा जा रहा है...' : 'अनुमोदन हेतु अनुरोध भेजें'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

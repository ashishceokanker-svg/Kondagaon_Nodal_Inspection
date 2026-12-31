// API Service with Supabase Cloud DB, Local Express Server & Offline LocalStorage Fallback

import { supabase, isSupabaseConfigured } from './supabaseClient';
import { DEFAULT_NODAL_OFFICERS } from './data/defaultOfficers';
import { matchBlock, getPanchayatsForBlock, getBlockForPanchayat, getCurrentMonthString, dateToMonthString, normalizeMonthString, monthsMatch, BLOCK_ADMIN_ACCOUNTS, MONTH_NAMES } from './constants';

const API_BASE = '/api';

const INSPECTION_TYPES = ['anganwadi', 'school', 'hostel', 'pds', 'chaupal', 'health', 'awas', 'nirman'];

const BASE_LIGHT_COLS = 'id,officer_id,officer_name,officer_designation,officer_mobile,block,district,panchayat,village,date,month,status,remarks,latitude,longitude,geo_accuracy,created_at,updated_at';

const TYPE_NAME_COL = {
  anganwadi: 'center_name',
  school: 'school_name',
  hostel: 'hostel_name',
  pds: 'shop_number',
  chaupal: 'chaupal_date',
  health: 'health_center_name',
  awas: 'beneficiary_name',
};

const EXCEL_EXTRA_COLS = {
  anganwadi: 'workerName:form_data->>workerName,rationStatus:form_data->>rationStatus,nrcChildrenCount:form_data->>nrcChildrenCount,nrcRemarks:form_data->>nrcRemarks,beneficiaries:form_data->beneficiaries',
  school: 'schoolLevel:form_data->>schoolLevel,headmasterName:form_data->>headmasterName,totalEnrolled:form_data->>totalEnrolled,presentToday:form_data->>presentToday,totalTeachers:form_data->>totalTeachers,presentTeachers:form_data->>presentTeachers,mdmStatus:form_data->>mdmStatus,drinkingWater:form_data->>drinkingWater,toiletStatus:form_data->>toiletStatus,academicRemarks:form_data->>academicRemarks,academicNotes:form_data->academicNotes',
  hostel: 'superintendentName:form_data->>superintendentName,sanctionedSeats:form_data->>sanctionedSeats,enrolledStudents:form_data->>enrolledStudents,presentStudents:form_data->>presentStudents,foodQuality:form_data->>foodQuality,securityStatus:form_data->>securityStatus,inspectionSummary:form_data->>inspectionSummary',
  pds: 'shopName:form_data->>shopName,shopId:form_data->>shopId,shopStatus:form_data->>shopStatus,agencyName:form_data->>agencyName,salesmanName:form_data->>salesmanName,totalCards:form_data->>totalCards,aplCards:form_data->>aplCards,bplCards:form_data->>bplCards,shopOpensRegularly:form_data->>shopOpensRegularly,stockBeneficiaryListDisplayed:form_data->>stockBeneficiaryListDisplayed,weightAndQualityOk:form_data->>weightAndQualityOk',
  chaupal: 'populationTotal:form_data->>populationTotal,complaintsCount:form_data->>complaintsCount,resolvedCount:form_data->>resolvedCount,complaints:form_data->>complaints',
  health: 'centerName:form_data->>centerName,centerType:form_data->>centerType,inchargeName:form_data->>inchargeName,essentialDrugsAvailable:form_data->>essentialDrugsAvailable,deliveryFacility:form_data->>deliveryFacility,institutionalDeliveries:form_data->>institutionalDeliveries',
  awas: 'fatherName:form_data->>fatherName,fatherHusbandName:form_data->>fatherHusbandName,sanctionYear:form_data->>sanctionYear,currentStage:form_data->>currentStage,constructionStage:form_data->>constructionStage,installmentAmount:form_data->>installmentAmount,installmentDate:form_data->>installmentDate,installmentStatus:form_data->>installmentStatus',
};

// Short-lived in-memory cache (avoids re-downloading all 8 tables when switching tabs)
const _lightCache = new Map();
const _inFlightLight = new Map();
const LIGHT_CACHE_TTL_MS = 30000;

function invalidateLightCache(type = null) {
  if (type) {
    _lightCache.delete(type);
    for (const key of _lightCache.keys()) {
      if (key.startsWith(`${type}:`)) _lightCache.delete(key);
    }
  } else {
    _lightCache.clear();
  }
}

function getLightSelectCols(type) {
  const nameCol = TYPE_NAME_COL[type];
  return nameCol ? `${BASE_LIGHT_COLS},${nameCol}` : BASE_LIGHT_COLS;
}

function getExcelSelectCols(type) {
  const light = getLightSelectCols(type);
  const extra = EXCEL_EXTRA_COLS[type];
  return extra ? `${light},${extra}` : light;
}

function safeSetLocalStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // Gracefully ignore QuotaExceededError on mobile WebViews
  }
}

function shouldTryLocalServer() {
  if (isSupabaseConfigured() && supabase) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

function applyInspectionFilters(items, filters = {}) {
  let result = items;
  if (filters.officerId && filters.officerId !== 'admin') {
    const mob = String(filters.officerMobile || '').trim();
    result = result.filter(item =>
      item.officerId === filters.officerId ||
      item.officer_id === filters.officerId ||
      (mob && String(item.officerMobile || item.officer_mobile || '').trim() === mob)
    );
  }
  if (filters.block && filters.block !== 'सभी विकासखण्ड' && filters.block !== 'समस्त विकासखण्ड') {
    result = result.filter(item => matchBlock(item.block || getBlockForPanchayat(item.panchayat), filters.block));
  }
  if (filters.panchayat && filters.panchayat !== 'सभी ग्राम पंचायतें' && filters.panchayat !== 'समस्त पंचायतें') {
    result = result.filter(item => item.panchayat === filters.panchayat);
  } else if (filters.panchayats && Array.isArray(filters.panchayats) && filters.panchayats.length > 0) {
    result = result.filter(item => filters.panchayats.includes(item.panchayat));
  }
  if (filters.startDate) {
    result = result.filter(item => (item.date || item.inspectionDate || '') >= filters.startDate);
  }
  if (filters.endDate) {
    result = result.filter(item => (item.date || item.inspectionDate || '') <= filters.endDate);
  }
  if (filters.month) {
    result = result.filter(item => monthsMatch(item.month, filters.month, item.date || item.inspectionDate));
  }
  return result;
}

export const DEFAULT_FORM_VISIBILITY = {
  hidePreliminaryInfo: true,
  hideHostelLocationFields: true,
  hideAnganwadiRation: true,
  hideSchoolAcademicExtra: true,
  hideHostelSuperintendent: true,
  hideHostelStaff: true,
  hideAwasMaterials: true,
};

export const DEFAULT_ADMIN_AUTH_CONFIG = {
  districtAdminPassword: 'admin#123',
  masterDataPassword: 'ashish#123',
  blockPasswords: BLOCK_ADMIN_ACCOUNTS.reduce((acc, item) => {
    acc[item.username] = item.password;
    return acc;
  }, {}),
  pendingBlockPasswordRequests: [],
  history: []
};

function mergeAdminAuthConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    districtAdminPassword: src.districtAdminPassword || DEFAULT_ADMIN_AUTH_CONFIG.districtAdminPassword,
    masterDataPassword: src.masterDataPassword || DEFAULT_ADMIN_AUTH_CONFIG.masterDataPassword,
    blockPasswords: {
      ...DEFAULT_ADMIN_AUTH_CONFIG.blockPasswords,
      ...(src.blockPasswords && typeof src.blockPasswords === 'object' ? src.blockPasswords : {})
    },
    pendingBlockPasswordRequests: Array.isArray(src.pendingBlockPasswordRequests) ? src.pendingBlockPasswordRequests : [],
    history: Array.isArray(src.history) ? src.history : []
  };
}

// Helper to convert inspection DB row to frontend object
function mapDbRowToInspection(row) {
  if (!row) return null;
  const formData = row.form_data || {};
  const rawMonth = row.month || formData.month || '';
  const rowDate = row.date || formData.date || '';
  const determinedMonth = normalizeMonthString(rawMonth, rowDate);
  const centerOrHealthName = row.center_name || row.health_center_name || formData.centerName || row.centerName || '';
  const shopDisplay = row.shop_number || formData.shopNumber || (formData.shopName || row.shopName
    ? ((formData.shopId || row.shopId) ? `${formData.shopName || row.shopName} (आईडी: ${formData.shopId || row.shopId})` : (formData.shopName || row.shopName))
    : (formData.shopId || row.shopId || ''));
  return {
    ...formData,
    ...row,
    id: row.id,
    officerId: row.officer_id || formData.officerId,
    officerName: row.officer_name || formData.officerName,
    officerDesignation: row.officer_designation || formData.officerDesignation,
    officerMobile: row.officer_mobile || formData.officerMobile,
    block: row.block || formData.block,
    district: row.district || formData.district || 'कोण्डागांव',
    panchayat: row.panchayat || formData.panchayat,
    village: row.village || formData.village,
    centerName: centerOrHealthName,
    schoolName: row.school_name || formData.schoolName || '',
    hostelName: row.hostel_name || formData.hostelName || '',
    shopNumber: shopDisplay,
    shopName: row.shopName || formData.shopName || shopDisplay,
    shopId: row.shopId || formData.shopId || '',
    beneficiaryName: row.beneficiary_name || formData.beneficiaryName || '',
    healthCenterName: row.health_center_name || formData.healthCenterName || row.centerName || formData.centerName || '',
    workName: row.work_name || formData.workName || '',
    date: rowDate,
    month: determinedMonth,
    rawMonth,
    status: row.status || formData.status || 'पूर्ण',
    remarks: row.remarks || formData.remarks || '',
    photoUrl: row.photo_url || formData.photoUrl || '',
    latitude: row.latitude ?? formData.latitude,
    longitude: row.longitude ?? formData.longitude,
    geoAccuracy: row.geo_accuracy ?? formData.geoAccuracy,
    createdAt: row.created_at || formData.createdAt,
    updatedAt: row.updated_at || formData.updatedAt,
  };
}

export function normalizeOfficer(officer) {
  if (!officer) return officer;
  const isGajendra = officer.id === 'nodal-makdi-4' || (officer.name && officer.name.includes('गजेन्द्र') && officer.name.includes('घुरडे'));
  if (isGajendra && officer.mobile !== '8962498501') {
    return { ...officer, mobile: '8962498501' };
  }
  return officer;
}

// Helper to convert frontend object to Supabase row matching exact schema columns
function mapInspectionToDbRow(type, data) {
  const id = data.id || `insp-${type}-${Date.now()}-${Math.round(Math.random() * 1000)}`;
  const currentOfficer = API.getCurrentOfficer();
  const rawMonth = data.month || currentOfficer?.selectedMonth || (data.date ? dateToMonthString(data.date) : getCurrentMonthString());
  const assignedMonth = normalizeMonthString(rawMonth, data.date);

  // Avoid duplicating large base64 photoUrl inside form_data JSONB (stored in photo_url column instead)
  const formDataClean = { ...data, id, month: assignedMonth };
  if (formDataClean.photoUrl && typeof formDataClean.photoUrl === 'string' && formDataClean.photoUrl.startsWith('data:')) {
    delete formDataClean.photoUrl;
  }

  const row = {
    id,
    officer_id: data.officerId || data.officer_id || '',
    officer_name: data.officerName || data.officer_name || '',
    officer_designation: data.officerDesignation || data.officer_designation || '',
    officer_mobile: data.officerMobile || data.officer_mobile || '',
    block: data.block || '',
    district: data.district || 'कोण्डागांव',
    panchayat: data.panchayat || '',
    village: data.village || '',
    date: data.date || '',
    month: assignedMonth,
    status: data.status || 'पूर्ण',
    remarks: data.remarks || data.overallRemarks || data.academicRemarks || '',
    photo_url: data.photoUrl || '',
    latitude: data.latitude ? Number(data.latitude) : null,
    longitude: data.longitude ? Number(data.longitude) : null,
    geo_accuracy: data.geoAccuracy ? Number(data.geoAccuracy) : null,
    form_data: formDataClean,
    updated_at: new Date().toISOString()
  };

  // Add only the specific valid column corresponding to this inspection type
  if (type === 'anganwadi') {
    row.center_name = data.centerName || data.center_name || '';
  } else if (type === 'school') {
    row.school_name = data.schoolName || data.school_name || '';
  } else if (type === 'hostel') {
    row.hostel_name = data.hostelName || data.hostel_name || '';
  } else if (type === 'pds') {
    const shopName = data.shopName || '';
    const shopId = data.shopId || '';
    row.shop_number = data.shopNumber || data.shop_number || (shopName ? (shopId ? `${shopName} (आईडी: ${shopId})` : shopName) : shopId);
  } else if (type === 'chaupal') {
    row.chaupal_date = data.chaupalDate || data.chaupal_date || data.date || '';
  } else if (type === 'health') {
    row.health_center_name = data.healthCenterName || data.health_center_name || data.centerName || '';
  } else if (type === 'awas') {
    row.beneficiary_name = data.beneficiaryName || data.beneficiary_name || '';
  } else if (type === 'nirman') {
    row.work_name = data.workName || data.work_name || '';
  }

  return row;
}

export const API = {
  // Officers Management
  async getOfficers() {
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase
          .from('nodal_officers')
          .select('*')
          .order('sno', { ascending: true });
        if (!error && data && data.length > 0) {
          const normalized = data.map(normalizeOfficer);
          const gajendra = data.find(o => o.id === 'nodal-makdi-4' || (o.name && o.name.includes('गजेन्द्र') && o.name.includes('घुरडे')));
          if (gajendra && gajendra.mobile !== '8962498501') {
            supabase.from('nodal_officers').update({ mobile: '8962498501' }).eq('id', gajendra.id).then(() => {}).catch(() => {});
          }
          localStorage.setItem('cached_officers', JSON.stringify(normalized));
          return normalized;
        }
      } catch (err) {
        console.warn('Supabase getOfficers failed, falling back:', err);
      }
    }

    // 2. Try Local Server (only if Supabase is not configured)
    if (shouldTryLocalServer()) {
      try {
        const res = await fetch(`${API_BASE}/officers`);
        if (res.ok) {
          const data = await res.json();
          const normalized = (data || []).map(normalizeOfficer);
          safeSetLocalStorage('cached_officers', normalized);
          return normalized;
        }
      } catch (err) {
        console.warn('Backend server unreachable, using offline cached officers:', err);
      }
    }

    // 3. Fallback to LocalStorage Cache or Embedded Default Officers (All 69 officers)
    const cached = localStorage.getItem('cached_officers');
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map(normalizeOfficer);
          localStorage.setItem('cached_officers', JSON.stringify(normalized));
          return normalized;
        }
      } catch (e) {
        console.warn('Failed to parse cached_officers:', e);
      }
    }

    const defaultNorm = DEFAULT_NODAL_OFFICERS.map(normalizeOfficer);
    try {
      localStorage.setItem('cached_officers', JSON.stringify(defaultNorm));
    } catch (e) {
      console.warn('Could not seed default officers to cache', e);
    }
    return defaultNorm;
  },

  async login(credentials) {
    const rawUsername = (credentials.username || '').trim().toLowerCase();
    const enteredAdminPass = (credentials.password || '').trim();

    // Admin check (District Admin OR Block Admin — reads live passwords from Supabase admin_auth_config)
    if (credentials.role === 'admin' || rawUsername === 'admin' || BLOCK_ADMIN_ACCOUNTS.some(acc => acc.username === rawUsername)) {
      const authConfig = await this.fetchAdminAuthConfig();

      // 1. District Admin (full access across all 5 blocks + Master Data + Delete + Password Approvals)
      if (!rawUsername || rawUsername === 'admin') {
        if (enteredAdminPass === (authConfig.districtAdminPassword || 'admin#123')) {
          const adminOfficer = {
            id: 'admin',
            name: 'जिला प्रशासक (Admin)',
            designation: 'कलेक्टर कार्यालय / जिला एडमिन',
            role: 'admin',
            isDistrictAdmin: true,
            isBlockAdmin: false,
            canDelete: true,
            block: 'सभी विकासखण्ड',
            district: 'कोण्डागांव',
            panchayat: 'समस्त ग्राम पंचायत',
            mobile: '9999999999',
            selectedMonth: credentials.month || getCurrentMonthString()
          };
          localStorage.setItem('current_officer', JSON.stringify(adminOfficer));
          return { success: true, officer: adminOfficer };
        }
        return { success: false, message: 'गलत जिला एडमिन पासवर्ड! कृपया सही पासवर्ड दर्ज करें।' };
      }

      // 2. Block Admin (strictly scoped to own block; NO delete permission; NO Master Data)
      const blockAccount = BLOCK_ADMIN_ACCOUNTS.find(acc => acc.username === rawUsername);
      if (blockAccount) {
        const expectedBlockPass = authConfig.blockPasswords?.[blockAccount.username] || blockAccount.password;
        if (enteredAdminPass === expectedBlockPass) {
          const blockAdminOfficer = {
            id: blockAccount.id,
            username: blockAccount.username,
            name: blockAccount.name,
            designation: blockAccount.designation,
            role: 'block_admin',
            isDistrictAdmin: false,
            isBlockAdmin: true,
            canDelete: false,
            block: blockAccount.block,
            district: 'कोण्डागांव',
            panchayat: `समस्त ग्राम पंचायत (${blockAccount.block})`,
            mobile: '',
            selectedMonth: credentials.month || getCurrentMonthString()
          };
          localStorage.setItem('current_officer', JSON.stringify(blockAdminOfficer));
          return { success: true, officer: blockAdminOfficer };
        }
        return { success: false, message: `गलत पासवर्ड! विकासखण्ड ${blockAccount.block} एडमिन का सही पासवर्ड दर्ज करें।` };
      }

      return { success: false, message: 'गलत एडमिन यूजरनेम! कृपया सूची से जिला या अपना विकासखण्ड चुनें।' };
    }

    // Nodal Officer Login
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        let query = supabase.from('nodal_officers').select('*');
        if (credentials.officerId) {
          query = query.eq('id', credentials.officerId);
        } else if (credentials.panchayat) {
          query = query.or(`panchayat.eq.${credentials.panchayat},panchayats.cs.["${credentials.panchayat}"]`);
        } else if (credentials.mobile) {
          query = query.eq('mobile', credentials.mobile.trim());
        }

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          // Find matching officer if multiple returned (e.g. identical panchayat names across blocks)
          let matched = data[0];
          if (credentials.officerId) {
            matched = data.find(o => o.id === credentials.officerId) || matched;
          } else if (credentials.block) {
            matched = data.find(o => matchBlock(o.block, credentials.block)) || matched;
          }

          let officer = normalizeOfficer(matched);
          const isGajendra = officer.id === 'nodal-makdi-4' || (officer.name && officer.name.includes('गजेन्द्र') && officer.name.includes('घुरडे'));
          if (isGajendra && isSupabaseConfigured() && supabase) {
            supabase.from('nodal_officers').update({ mobile: '8962498501' }).eq('id', officer.id).then(() => {}).catch(() => {});
          }

          const enteredPass = (credentials.password || '').trim();
          const registeredMobile = (officer.mobile || '').trim();

          const isPassValid = enteredPass === registeredMobile || (isGajendra && (enteredPass === '8962498501' || enteredPass === '7974368756'));
          if (!isPassValid) {
            return {
              success: false,
              message: 'गलत पासवर्ड! आपका पासवर्ड आपका पंजीकृत 10 अंकों का मोबाइल नंबर है।'
            };
          }

          const officerWithMonth = {
            ...officer,
            mobile: isGajendra ? '8962498501' : officer.mobile,
            selectedMonth: credentials.month || getCurrentMonthString()
          };
          localStorage.setItem('current_officer', JSON.stringify(officerWithMonth));
          return { success: true, officer: officerWithMonth };
        }
      } catch (err) {
        console.warn('Supabase login failed, trying local fallback:', err);
      }
    }

    // 2. Try Local Server
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials)
      });
      const data = await res.json();
      if (data.success && data.officer) {
        const normalized = normalizeOfficer(data.officer);
        localStorage.setItem('current_officer', JSON.stringify(normalized));
        return { ...data, officer: normalized };
      }
      if (res.status === 401 || res.status === 404) {
        return data;
      }
    } catch (err) {
      console.warn('Offline login fallback:', err);
    }

    // 3. Fallback to LocalStorage Cached Officers or Default Officers
    const cached = localStorage.getItem('cached_officers');
    let list = DEFAULT_NODAL_OFFICERS;
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
      } catch (e) {
        console.warn('Fallback parse error:', e);
      }
    }

    const foundRaw = list.find(o => 
      (credentials.panchayat && (o.panchayat === credentials.panchayat || (o.panchayats && o.panchayats.includes(credentials.panchayat)))) ||
      (credentials.officerId && o.id === credentials.officerId) ||
      (credentials.mobile && o.mobile === credentials.mobile.trim())
    );
    if (foundRaw) {
      const found = normalizeOfficer(foundRaw);
      const isGajendra = found.id === 'nodal-makdi-4' || (found.name && found.name.includes('गजेन्द्र') && found.name.includes('घुरडे'));
      const entered = (credentials.password || '').trim();
      const expected = (found.mobile || '').trim();
      const match = entered === expected || (isGajendra && (entered === '8962498501' || entered === '7974368756'));
      if (match) {
        const officerWithMonth = { ...found, mobile: isGajendra ? '8962498501' : found.mobile, selectedMonth: credentials.month || getCurrentMonthString() };
        localStorage.setItem('current_officer', JSON.stringify(officerWithMonth));
        return { success: true, officer: officerWithMonth };
      } else {
        return { success: false, message: 'गलत पासवर्ड! आपका पासवर्ड आपका पंजीकृत 10 अंकों का मोबाइल नंबर है।' };
      }
    }

    return { success: false, message: 'चयनित ग्राम पंचायत हेतु कोई नोडल अधिकारी नहीं मिला या इंटरनेट बंद है।' };
  },

  async saveOfficer(officerData) {
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        const id = officerData.id || `off-${Date.now()}`;
        const row = {
          id,
          sno: Number(officerData.sno) || 0,
          name: officerData.name,
          designation: officerData.designation || '',
          mobile: officerData.mobile,
          block: officerData.block,
          district: officerData.district || 'कोण्डागांव',
          panchayat: officerData.panchayat || '',
          panchayats: officerData.panchayats || (officerData.panchayat ? [officerData.panchayat] : []),
          is_active: officerData.is_active !== false,
          updated_at: new Date().toISOString()
        };
        const { data, error } = await supabase.from('nodal_officers').upsert(row).select().single();
        if (!error && data) {
          this._updateCachedOfficer(data);
          return { success: true, officer: data };
        }
      } catch (err) {
        console.warn('Supabase saveOfficer failed:', err);
      }
    }

    // 2. Try Local Server
    try {
      const isEdit = !!officerData.id;
      const url = isEdit ? `${API_BASE}/officers/${officerData.id}` : `${API_BASE}/officers`;
      const method = isEdit ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(officerData)
      });
      const data = await res.json();
      if (data.officer) this._updateCachedOfficer(data.officer);
      return data;
    } catch (err) {
      console.warn('Local saveOfficer failed, saving in cache:', err);
      const saved = { ...officerData, id: officerData.id || `off-local-${Date.now()}` };
      this._updateCachedOfficer(saved);
      return { success: true, officer: saved, isOffline: true };
    }
  },

  async deleteOfficer(id) {
    const current = this.getCurrentOfficer();
    if (current?.role === 'block_admin' || current?.canDelete === false) {
      return { success: false, message: 'ब्लॉक एडमिन को नोडल अधिकारी हटाने (Delete) की अनुमति नहीं है।' };
    }
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.from('nodal_officers').delete().eq('id', id);
      } catch (err) {
        console.warn('Supabase deleteOfficer failed:', err);
      }
    }

    // 2. Try Local Server
    try {
      await fetch(`${API_BASE}/officers/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('Local deleteOfficer failed:', err);
    }

    // Update cache
    const cached = localStorage.getItem('cached_officers');
    let list = DEFAULT_NODAL_OFFICERS;
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
      } catch (e) {
        console.warn('Cache parse error in delete:', e);
      }
    }
    list = list.filter(o => o.id !== id);
    localStorage.setItem('cached_officers', JSON.stringify(list));
    return { success: true, message: 'अधिकारी सफलतापूर्वक हटा दिया गया।' };
  },

  _updateCachedOfficer(officer) {
    try {
      const cached = localStorage.getItem('cached_officers');
      let list = DEFAULT_NODAL_OFFICERS;
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
        } catch (e) {
          console.warn('Cache parse error in update:', e);
        }
      } else {
        list = [...DEFAULT_NODAL_OFFICERS];
      }
      const idx = list.findIndex(o => o.id === officer.id);
      if (idx >= 0) list[idx] = officer;
      else list.push(officer);
      localStorage.setItem('cached_officers', JSON.stringify(list));
    } catch (e) {
      console.warn('Cache update error:', e);
    }
  },

  getCurrentOfficer() {
    const raw = localStorage.getItem('current_officer');
    return raw ? JSON.parse(raw) : null;
  },

  logout() {
    localStorage.removeItem('current_officer');
  },

  // Form Visibility Settings (Controlled by Admin with password ashish#123)
  getFormVisibilitySettings() {
    try {
      const cached = localStorage.getItem('form_visibility_settings');
      if (cached) {
        return { ...DEFAULT_FORM_VISIBILITY, ...JSON.parse(cached) };
      }
    } catch (e) {
      console.warn('Error reading form visibility cache:', e);
    }
    return { ...DEFAULT_FORM_VISIBILITY };
  },

  async fetchFormVisibilitySettings() {
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase
          .from('masters')
          .select('panchayats')
          .eq('id', 'app_config')
          .single();
        if (!error && data && data.panchayats) {
          const settings = { ...DEFAULT_FORM_VISIBILITY, ...data.panchayats };
          localStorage.setItem('form_visibility_settings', JSON.stringify(settings));
          window.dispatchEvent(new CustomEvent('form_visibility_changed', { detail: settings }));
          return settings;
        }
      } catch (err) {
        console.warn('Supabase fetchFormVisibilitySettings failed:', err);
      }
    }
    return this.getFormVisibilitySettings();
  },

  async saveFormVisibilitySettings(settings) {
    const updated = { ...this.getFormVisibilitySettings(), ...settings };
    localStorage.setItem('form_visibility_settings', JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('form_visibility_changed', { detail: updated }));

    if (isSupabaseConfigured() && supabase) {
      try {
        const { error } = await supabase.from('masters').upsert({
          id: 'app_config',
          district: 'config',
          panchayats: updated,
          updated_at: new Date().toISOString()
        });
        if (error) {
          console.warn('Supabase saveFormVisibilitySettings error:', error);
        }
      } catch (err) {
        console.warn('Supabase saveFormVisibilitySettings exception:', err);
      }
    }
    return { success: true, settings: updated };
  },

  // Admin & Block Admin Password Configuration + Approval Workflow (Stored in Supabase masters row id='admin_auth_config')
  getAdminAuthConfig() {
    try {
      const cached = localStorage.getItem('admin_auth_config');
      if (cached) return mergeAdminAuthConfig(JSON.parse(cached));
    } catch (e) {}
    return mergeAdminAuthConfig(null);
  },

  async fetchAdminAuthConfig() {
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase
          .from('masters')
          .select('panchayats')
          .eq('id', 'admin_auth_config')
          .maybeSingle();
        if (!error && data && data.panchayats) {
          const cfg = mergeAdminAuthConfig(data.panchayats);
          safeSetLocalStorage('admin_auth_config', cfg);
          return cfg;
        }
      } catch (err) {
        console.warn('Supabase fetchAdminAuthConfig failed:', err);
      }
    }
    return this.getAdminAuthConfig();
  },

  async saveAdminAuthConfig(nextConfig) {
    const merged = mergeAdminAuthConfig(nextConfig);
    safeSetLocalStorage('admin_auth_config', merged);
    if (isSupabaseConfigured() && supabase) {
      const { error } = await supabase.from('masters').upsert({
        id: 'admin_auth_config',
        district: 'config',
        blocks: [],
        panchayats: merged,
        updated_at: new Date().toISOString()
      });
      if (error) {
        console.warn('Supabase saveAdminAuthConfig error:', error);
        return { success: false, message: 'क्लाउड पर पासवर्ड सेटिंग सेव करने में त्रुटि आई। कृपया इंटरनेट जांचें।' };
      }
    }
    try {
      window.dispatchEvent(new CustomEvent('admin_auth_updated', { detail: merged }));
    } catch (e) {}
    return { success: true, config: merged };
  },

  async requestBlockPasswordChange({ username, block, currentPassword, newPassword, requestedBy }) {
    const u = (username || '').trim().toLowerCase();
    const blockAccount = BLOCK_ADMIN_ACCOUNTS.find(a => a.username === u);
    if (!blockAccount) {
      return { success: false, message: 'अमान्य ब्लॉक एडमिन खाता।' };
    }
    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, message: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' };
    }
    const cfg = await this.fetchAdminAuthConfig();
    const activePass = cfg.blockPasswords?.[u] || blockAccount.password;
    if ((currentPassword || '').trim() !== activePass) {
      return { success: false, message: 'वर्तमान पासवर्ड गलत है! कृपया सही वर्तमान पासवर्ड दर्ज करें।' };
    }
    if (newPassword.trim() === activePass) {
      return { success: false, message: 'नया पासवर्ड वर्तमान पासवर्ड से अलग होना चाहिए।' };
    }

    const reqId = `pwreq-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    // Keep one active pending request per block (replace older pending request for same block)
    const remaining = (cfg.pendingBlockPasswordRequests || []).filter(
      r => !(r.username === u && r.status === 'pending')
    );
    const newReq = {
      id: reqId,
      username: u,
      block: block || blockAccount.block,
      requestedPassword: newPassword.trim(),
      requestedBy: requestedBy || blockAccount.name,
      requestedAt: new Date().toISOString(),
      status: 'pending'
    };
    const nextCfg = {
      ...cfg,
      pendingBlockPasswordRequests: [newReq, ...remaining]
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return {
      success: true,
      request: newReq,
      message: 'आपका पासवर्ड बदलाव अनुरोध जिला एडमिन के अनुमोदन (Approval) हेतु भेज दिया गया है। अनुमोदन के बाद ही नया पासवर्ड लागू होगा।'
    };
  },

  async approveBlockPasswordRequest(requestId) {
    const cfg = await this.fetchAdminAuthConfig();
    const target = (cfg.pendingBlockPasswordRequests || []).find(r => r.id === requestId && r.status === 'pending');
    if (!target) {
      return { success: false, message: 'यह अनुरोध पहले ही निष्पादित हो चुका है या उपलब्ध नहीं है।' };
    }
    const nextBlockPasswords = {
      ...cfg.blockPasswords,
      [target.username]: target.requestedPassword
    };
    const remaining = (cfg.pendingBlockPasswordRequests || []).filter(r => r.id !== requestId);
    const historyEntry = {
      id: target.id,
      action: 'block_password_approved',
      block: target.block,
      username: target.username,
      status: 'approved',
      at: new Date().toISOString(),
      note: `विकासखण्ड ${target.block} का नया पासवर्ड अनुमोदित कर लागू किया गया।`
    };
    const nextCfg = {
      ...cfg,
      blockPasswords: nextBlockPasswords,
      pendingBlockPasswordRequests: remaining,
      history: [historyEntry, ...(cfg.history || [])].slice(0, 30)
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return { success: true, config: saveRes.config, message: `विकासखण्ड ${target.block} का नया पासवर्ड सफलतापूर्वक अनुमोदित एवं लागू हो गया!` };
  },

  async rejectBlockPasswordRequest(requestId) {
    const cfg = await this.fetchAdminAuthConfig();
    const target = (cfg.pendingBlockPasswordRequests || []).find(r => r.id === requestId && r.status === 'pending');
    if (!target) {
      return { success: false, message: 'यह अनुरोध उपलब्ध नहीं है।' };
    }
    const remaining = (cfg.pendingBlockPasswordRequests || []).filter(r => r.id !== requestId);
    const historyEntry = {
      id: target.id,
      action: 'block_password_rejected',
      block: target.block,
      username: target.username,
      status: 'rejected',
      at: new Date().toISOString(),
      note: `विकासखण्ड ${target.block} का पासवर्ड बदलाव अनुरोध अस्वीकार किया गया (पुराना पासवर्ड जारी)।`
    };
    const nextCfg = {
      ...cfg,
      pendingBlockPasswordRequests: remaining,
      history: [historyEntry, ...(cfg.history || [])].slice(0, 30)
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return { success: true, config: saveRes.config, message: `विकासखण्ड ${target.block} का अनुरोध अस्वीकार कर दिया गया। पुराना पासवर्ड सक्रिय रहेगा।` };
  },

  async setBlockPasswordDirect({ username, newPassword }) {
    const u = (username || '').trim().toLowerCase();
    const blockAccount = BLOCK_ADMIN_ACCOUNTS.find(a => a.username === u);
    if (!blockAccount) return { success: false, message: 'अमान्य ब्लॉक।' };
    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, message: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' };
    }
    const cfg = await this.fetchAdminAuthConfig();
    const nextCfg = {
      ...cfg,
      blockPasswords: { ...cfg.blockPasswords, [u]: newPassword.trim() },
      pendingBlockPasswordRequests: (cfg.pendingBlockPasswordRequests || []).filter(r => r.username !== u),
      history: [{
        id: `adm-${Date.now()}`,
        action: 'block_password_reset',
        block: blockAccount.block,
        username: u,
        status: 'updated',
        at: new Date().toISOString(),
        note: `जिला एडमिन द्वारा विकासखण्ड ${blockAccount.block} का पासवर्ड सीधे अपडेट किया गया।`
      }, ...(cfg.history || [])].slice(0, 30)
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return { success: true, config: saveRes.config, message: `विकासखण्ड ${blockAccount.block} का पासवर्ड सफलतापूर्वक अपडेट हो गया!` };
  },

  async changeDistrictAdminPassword({ currentPassword, newPassword }) {
    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, message: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' };
    }
    const cfg = await this.fetchAdminAuthConfig();
    if ((currentPassword || '').trim() !== cfg.districtAdminPassword) {
      return { success: false, message: 'वर्तमान जिला एडमिन पासवर्ड गलत है!' };
    }
    const nextCfg = {
      ...cfg,
      districtAdminPassword: newPassword.trim(),
      history: [{
        id: `dist-${Date.now()}`,
        action: 'district_password_changed',
        block: 'जिला एडमिन',
        username: 'admin',
        status: 'updated',
        at: new Date().toISOString(),
        note: 'जिला एडमिन (admin) लॉगिन पासवर्ड बदला गया।'
      }, ...(cfg.history || [])].slice(0, 30)
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return { success: true, config: saveRes.config, message: 'जिला एडमिन (admin) लॉगिन पासवर्ड सफलतापूर्वक बदल दिया गया!' };
  },

  async changeMasterDataPassword({ currentPassword, newPassword }) {
    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, message: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' };
    }
    const cfg = await this.fetchAdminAuthConfig();
    if ((currentPassword || '').trim() !== cfg.masterDataPassword) {
      return { success: false, message: 'वर्तमान मास्टर डेटा पासवर्ड गलत है!' };
    }
    const nextCfg = {
      ...cfg,
      masterDataPassword: newPassword.trim(),
      history: [{
        id: `mdata-${Date.now()}`,
        action: 'master_password_changed',
        block: 'मास्टर डेटा ऑथ',
        username: 'master_data',
        status: 'updated',
        at: new Date().toISOString(),
        note: 'मास्टर डेटा प्रबंधन (Master Data Auth) पासवर्ड बदला गया।'
      }, ...(cfg.history || [])].slice(0, 30)
    };
    const saveRes = await this.saveAdminAuthConfig(nextCfg);
    if (!saveRes.success) return saveRes;
    return { success: true, config: saveRes.config, message: 'मास्टर डेटा प्रबंधन पासवर्ड सफलतापूर्वक बदल दिया गया!' };
  },

  async refreshAllData() {
    // 1. Fetch latest visibility settings & admin auth config from Supabase
    await this.fetchFormVisibilitySettings();
    await this.fetchAdminAuthConfig();

    // 2. Fetch latest masters
    try {
      if (isSupabaseConfigured() && supabase) {
        const { data } = await supabase.from('masters').select('*').eq('id', 'kondagaon_master').single();
        if (data) {
          localStorage.setItem('cached_masters', JSON.stringify(data));
        }
      }
    } catch (e) {}

    // 3. Fetch latest officers
    try {
      if (isSupabaseConfigured() && supabase) {
        const { data: officersData } = await supabase.from('nodal_officers').select('*').order('sno', { ascending: true });
        if (officersData && officersData.length > 0) {
          localStorage.setItem('cached_officers', JSON.stringify(officersData));
        }
      }
    } catch (e) {}

    // 4. Invalidate memory & all stale local caches (officers/masters kept freshly updated above)
    invalidateLightCache();
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k === 'cached_goswara' || k.startsWith('cached_inspections_') || k.startsWith('cached_compliance_'))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch (e) {}

    // 5. Clear browser cache storage if available
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      } catch (e) {}
    }

    return { success: true };
  },

  // Masters Data
  async getMasters() {
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase.from('masters').select('*').eq('id', 'kondagaon_master').single();
        if (!error && data) {
          localStorage.setItem('cached_masters', JSON.stringify(data));
          return data;
        }
      } catch (err) {
        console.warn('Supabase getMasters failed:', err);
      }
    }

    // 2. Try Local Server (only if Supabase is not configured)
    if (shouldTryLocalServer()) {
      try {
        const res = await fetch(`${API_BASE}/masters`);
        if (res.ok) {
          const data = await res.json();
          safeSetLocalStorage('cached_masters', data);
          return data;
        }
      } catch (err) {
        console.warn('Using fallback masters data:', err);
      }
    }

    // 3. Fallback
    const cached = localStorage.getItem('cached_masters');
    return cached ? JSON.parse(cached) : {
      district: 'कोण्डागांव',
      blocks: ['फरसगांव', 'बड़ेराजपुर', 'कोण्डागांव', 'केशकाल', 'माकड़ी'],
      panchayats: {
        'फरसगांव': [
          'फुण्डर', 'मोहलई', 'बाड़ागांव', 'बनचपई', 'लंजोड़ा', 'भानपुरी', 'कोसागांव', 'झाकरी', 'बड़ेओड़ागांव', 'बड़गई',
          'पावड़ा', 'मोदेबेड़मा', 'जैतपुरी', 'बोरगांव', 'सोड़मा', 'बंजोड़ा', 'मोहपाल', 'बंगोली', 'बड़ेडोंगर', 'चनियागांव',
          'देवगांव', 'जामगांव', 'छिन्दलीबेड़ा', 'गवाड़ी', 'बोकराबेड़ा', 'हाटचपई', 'कोकोड़ाजुगानार', 'परोदा', 'मांझीआंठगांव', 'चिचाड़ी',
          'बानगांव', 'गटटीपलना', 'पतोड़ा', 'कोराड़बड़गांव', 'भण्डारवण्डी', 'आलोर', 'झाटीबन', 'मोदे', 'कन्हारगांव', 'कोनगुड़',
          'उरन्दाबेड़ा', 'आमगांव', 'शंकरपुर', 'फूफगांव', 'बोरगांव (पूर्वी)', 'पाण्डेआठगांव', 'चांदागांव', 'सिंगारपुरी', 'चुरेगांव', 'हिरी',
          'भूमका', 'गोड़मा', 'कोरई', 'तोरण्ड', 'कोटपाड़', 'खण्डसरा', 'मांदागांव', 'भोंगापाल', 'चांदाबेड़ा', 'छिंदली',
          'जुगानीकलार', 'कुल्हाड़गांव', 'भण्डारसिवनी', 'चरकई', 'सिरपुर', 'कुम्हारबड़गांव', 'पलना', 'चिंगनार', 'कसई फरसगांव', 'मैनपुर',
          'मोड़ेगा', 'सिरसीकलार', 'कबोंगा'
        ],
        'बड़ेराजपुर': ['बाँसकोट', 'तितरवण्ड', 'बड़बत्तर', 'ढोढरा', 'रामपुर', 'बस्तरबुड्रा', 'पिटेचुवा', 'खरगांव', 'जिरीपारा', 'बैजनपुरी', 'खलारी', 'कोसमी', 'हात्मा', 'कोरहोबेड़ा', 'कोरगांव', 'टेंवसा', 'कलगांव', 'कोंगेरा', 'सोनपुर', 'पेण्ड्रावन', 'होनावण्डी', 'बाड़ागांव', 'काँदेकरा', 'मचली', 'पारोण्ड', 'खजरावण्ड', 'आमगांव', 'बड़ेराजपुर', 'छोटेराजपुर', 'माड़ोकी खरगांव', 'कोपरा', 'छिन्दली', 'धामनपुरी', 'किबड़ा', 'बालेंगा', 'लिहागांव', 'पलना', 'चिचाड़ी', 'सालना', 'मारंगपुरी', 'केरागांव', 'हरवेल', 'पीढ़ापाल', 'नौकाबेड़ा', 'जोड़ेकेरा', 'गम्हरी', "विश्रामपुरी 'अ'", "विश्रामपुरी 'ब'", 'बीरापारा'],
        'कोण्डागांव': ['बनियागांव', 'दहीकोंगा', 'जुगानी', 'बम्हनी', 'लंजोड़ा'],
        'केशकाल': ['बटराली', 'अरण्डी', 'तमोरा', 'दादरगढ़', 'सुरदोंग'],
        'माकड़ी': ['अनंतपुर', 'बालेंग', 'कांगोली', 'रांधना', 'शामपुर']
      }
    };
  },

  // Inspections CRUD (Lightweight mode by default for ultra-fast reports & zero timeouts)
  async getInspections(type, filters = {}, options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const useServerOfficerFilter = Boolean(filters.officerId && filters.officerId !== 'admin' && !filters.officerMobile);
    const cacheKey = `${type}:${useServerOfficerFilter ? filters.officerId : 'all'}`;

    // Helper to merge matching offline drafts
    const mergeDrafts = (mapped) => {
      let drafts = applyInspectionFilters(this.getOfflineDrafts(type), filters);
      // Avoid duplicates if draft already synced with same id
      const existingIds = new Set(mapped.map(m => m.id));
      drafts = drafts.filter(d => !existingIds.has(d.id));
      return [...drafts, ...mapped];
    };

    // 0. Check short-lived in-memory cache first
    if (!forceRefresh && isSupabaseConfigured() && supabase) {
      const cachedEntry = _lightCache.get(cacheKey);
      if (cachedEntry && (Date.now() - cachedEntry.ts) < LIGHT_CACHE_TTL_MS) {
        return mergeDrafts(applyInspectionFilters(cachedEntry.data, filters));
      }
    }

    // 1. Try Supabase with lightweight top-level columns (NEVER touches photo_url / TOASTed form_data)
    if (isSupabaseConfigured() && supabase) {
      try {
        const fetchTask = (async () => {
          if (type === 'nirman') {
            const { data, error } = await supabase
              .from('masters')
              .select('id,blocks,panchayats,updated_at')
              .eq('district', 'inspections_nirman');
            if (error) throw error;
            const mapped = (Array.isArray(data) ? data : []).map(r => {
              const p = r.panchayats || {};
              const date = p.date || (r.updated_at ? r.updated_at.slice(0, 10) : '');
              const rawMonth = p.month || '';
              return {
                ...p,
                id: r.id,
                date,
                month: normalizeMonthString(rawMonth, date),
                rawMonth,
                block: p.block || (Array.isArray(r.blocks) ? r.blocks[0] : ''),
                panchayat: p.panchayat || (Array.isArray(r.blocks) ? r.blocks[1] : ''),
                officerId: p.officerId || (Array.isArray(r.blocks) ? r.blocks[2] : '')
              };
            });
            mapped.sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0));
            return mapped;
          } else {
            const lightCols = getLightSelectCols(type);
            let query = supabase.from(`inspections_${type}`).select(lightCols);
            if (useServerOfficerFilter) {
              query = query.eq('officer_id', filters.officerId);
            }
            query = query.order('created_at', { ascending: false }).limit(5000);

            const { data, error } = await query;
            if (error) throw error;
            return (Array.isArray(data) ? data : []).map(mapDbRowToInspection);
          }
        })();

        // Deduplicate concurrent identical requests
        const pending = _inFlightLight.get(cacheKey);
        const mapped = (!forceRefresh && pending) ? await pending : await (() => {
          _inFlightLight.set(cacheKey, fetchTask);
          return fetchTask.finally(() => _inFlightLight.delete(cacheKey));
        })();

        _lightCache.set(cacheKey, { ts: Date.now(), data: mapped });
        if (cacheKey.endsWith(':all')) {
          safeSetLocalStorage(`cached_inspections_${type}`, mapped);
        }
        return mergeDrafts(applyInspectionFilters(mapped, filters));
      } catch (err) {
        console.warn(`Supabase getInspections failed for ${type}:`, err);
        if (options.throwOnError) throw err;
      }
    }

    // 2. Try Local Server (only if Supabase is not configured / localhost dev)
    if (shouldTryLocalServer()) {
      const params = new URLSearchParams();
      if (filters.officerId) params.append('officerId', filters.officerId);
      if (filters.block) params.append('block', filters.block);
      if (filters.panchayat) params.append('panchayat', filters.panchayat);
      if (filters.startDate) params.append('startDate', filters.startDate);
      if (filters.endDate) params.append('endDate', filters.endDate);
      if (filters.month) params.append('month', filters.month);

      try {
        const res = await fetch(`${API_BASE}/inspections/${type}?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          safeSetLocalStorage(`cached_inspections_${type}`, data);
          return mergeDrafts(data);
        }
      } catch (err) {
        console.warn(`Using cached inspections for ${type}:`, err);
      }
    }

    // 3. Fallback to LocalStorage Cache + Drafts
    let list = [];
    try {
      const cached = localStorage.getItem(`cached_inspections_${type}`);
      list = cached ? JSON.parse(cached) : [];
    } catch (e) {
      list = [];
    }
    return mergeDrafts(applyInspectionFilters(list, filters));
  },

  // Fetch single full inspection record (with photo_url and full form_data) for Eye / Print Modal
  async getInspectionById(type, id) {
    if (!id || !isSupabaseConfigured() || !supabase) return null;
    try {
      if (type === 'nirman') {
        const { data, error } = await supabase
          .from('masters')
          .select('id,blocks,panchayats,updated_at')
          .eq('id', id)
          .single();
        if (!error && data) {
          const p = data.panchayats || {};
          const date = p.date || (data.updated_at ? data.updated_at.slice(0, 10) : '');
          return {
            ...p,
            id: data.id,
            date,
            month: normalizeMonthString(p.month || '', date),
            block: p.block || (Array.isArray(data.blocks) ? data.blocks[0] : ''),
            panchayat: p.panchayat || (Array.isArray(data.blocks) ? data.blocks[1] : ''),
            officerId: p.officerId || (Array.isArray(data.blocks) ? data.blocks[2] : '')
          };
        }
      } else {
        const { data, error } = await supabase
          .from(`inspections_${type}`)
          .select('*')
          .eq('id', id)
          .single();
        if (!error && data) {
          return mapDbRowToInspection(data);
        }
      }
    } catch (err) {
      console.warn(`getInspectionById failed for ${type}/${id}:`, err);
    }
    return null;
  },

  // Chunked Excel query (fetches form_data fields via JSON path without base64 photos, with timeout fallback)
  async getInspectionsForExcel(type, filters = {}) {
    if (type === 'nirman' || !isSupabaseConfigured() || !supabase) {
      return this.getInspections(type, filters);
    }

    try {
      const excelCols = getExcelSelectCols(type);
      const CHUNK_SIZE = 50;
      const allRows = [];
      let offset = 0;

      while (true) {
        let query = supabase
          .from(`inspections_${type}`)
          .select(excelCols)
          .order('created_at', { ascending: false })
          .range(offset, offset + CHUNK_SIZE - 1);

        if (filters.officerId && filters.officerId !== 'admin' && !filters.officerMobile) {
          query = query.eq('officer_id', filters.officerId);
        }

        const { data, error } = await query;
        if (error) {
          // Retry with smaller chunk on statement timeout
          const SMALL_CHUNK = 15;
          let retryOk = true;
          for (let sub = offset; sub < offset + CHUNK_SIZE; sub += SMALL_CHUNK) {
            let subQ = supabase
              .from(`inspections_${type}`)
              .select(excelCols)
              .order('created_at', { ascending: false })
              .range(sub, sub + SMALL_CHUNK - 1);
            if (filters.officerId && filters.officerId !== 'admin' && !filters.officerMobile) {
              subQ = subQ.eq('officer_id', filters.officerId);
            }
            const subRes = await subQ;
            if (subRes.error) {
              retryOk = false;
              break;
            }
            if (Array.isArray(subRes.data)) {
              allRows.push(...subRes.data);
              if (subRes.data.length < SMALL_CHUNK) {
                offset = -1; // done
                break;
              }
            }
          }
          if (!retryOk) {
            console.warn(`Excel chunked fetch fell back to light rows for ${type}:`, error);
            return this.getInspections(type, filters);
          }
          if (offset === -1) break;
          offset += CHUNK_SIZE;
          continue;
        }

        if (!Array.isArray(data) || data.length === 0) break;
        allRows.push(...data);
        if (data.length < CHUNK_SIZE) break;
        offset += CHUNK_SIZE;
      }

      const mapped = allRows.map(mapDbRowToInspection);
      const drafts = applyInspectionFilters(this.getOfflineDrafts(type), filters);
      const existingIds = new Set(mapped.map(m => m.id));
      return [...drafts.filter(d => !existingIds.has(d.id)), ...applyInspectionFilters(mapped, filters)];
    } catch (err) {
      console.warn(`getInspectionsForExcel failed for ${type}, falling back to light rows:`, err);
      return this.getInspections(type, filters);
    }
  },

  async saveInspection(type, data) {
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        if (type === 'nirman') {
          const id = data.id || `insp-nirman-${Date.now()}-${Math.round(Math.random() * 1000)}`;
          const rawMonth = data.month || (data.date ? dateToMonthString(data.date) : getCurrentMonthString());
          const month = normalizeMonthString(rawMonth, data.date);
          const itemToSave = { ...data, id, type: 'nirman', month };
          const row = {
            id,
            district: 'inspections_nirman',
            blocks: [data.block || '', data.panchayat || '', data.officerId || ''],
            panchayats: itemToSave,
            updated_at: new Date().toISOString()
          };
          const { error } = await supabase.from('masters').upsert(row);
          if (!error) {
            invalidateLightCache('nirman');
            localStorage.removeItem('cached_goswara');
            this.removeOfflineDraft('nirman', data.draftId || id);
            this._updateCachedInspection('nirman', itemToSave);
            try {
              window.dispatchEvent(new CustomEvent('inspections_updated', { detail: { type: 'nirman', item: itemToSave } }));
            } catch (e) {}
            return { success: true, item: itemToSave };
          } else {
            console.warn('Supabase nirman upsert error:', error);
          }
        } else {
          const dbRow = mapInspectionToDbRow(type, data);
          const { data: savedRows, error } = await supabase
            .from(`inspections_${type}`)
            .upsert(dbRow)
            .select();

          if (!error) {
            const rowToUse = (savedRows && savedRows.length > 0) ? savedRows[0] : dbRow;
            const item = mapDbRowToInspection(rowToUse);
            invalidateLightCache(type);
            localStorage.removeItem('cached_goswara');
            this.removeOfflineDraft(type, data.draftId || data.id);
            this._updateCachedInspection(type, item);
            try {
              window.dispatchEvent(new CustomEvent('inspections_updated', { detail: { type, item } }));
            } catch (e) {}
            return { success: true, item };
          } else {
            console.warn('Supabase upsert error, falling back to local/draft:', error);
          }
        }
      } catch (err) {
        console.warn('Supabase save failed:', err);
      }
    }

    // 2. Try Local Server
    try {
      const res = await fetch(`${API_BASE}/inspections/${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const result = await res.json();
        this.removeOfflineDraft(type, data.draftId || data.id);
        this._updateCachedInspection(type, result.item || data);
        return result;
      }
    } catch (err) {
      console.warn('Backend unavailable, saving offline draft:', err);
    }

    // 3. Save as Offline Draft
    const savedDraft = this.saveOfflineDraft(type, data);
    return { success: true, item: savedDraft, isOffline: true };
  },

  async deleteInspection(type, id) {
    const current = this.getCurrentOfficer();
    const isDistrictAdmin = current?.role === 'admin' || current?.id === 'admin';
    if (!isDistrictAdmin) {
      return { success: false, message: 'निरीक्षण प्रविष्टि हटाने (Delete) का अधिकार केवल जिला एडमिन को है।' };
    }
    // 1. Try Supabase
    if (isSupabaseConfigured() && supabase) {
      try {
        if (type === 'nirman') {
          await supabase.from('masters').delete().eq('id', id);
        } else {
          await supabase.from(`inspections_${type}`).delete().eq('id', id);
        }
      } catch (err) {
        console.warn('Supabase delete failed:', err);
      }
    }

    // 2. Try Local Server
    try {
      await fetch(`${API_BASE}/inspections/${type}/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('Local delete failed:', err);
    }

    // Remove from offline drafts and cache
    invalidateLightCache(type);
    this.removeOfflineDraft(type, id);
    localStorage.removeItem('cached_goswara');
    const cached = localStorage.getItem(`cached_inspections_${type}`);
    if (cached) {
      const list = JSON.parse(cached).filter(i => i.id !== id);
      localStorage.setItem(`cached_inspections_${type}`, JSON.stringify(list));
    }
    try {
      window.dispatchEvent(new CustomEvent('inspections_updated', { detail: { type, id } }));
    } catch (e) {}
    return { success: true };
  },

  _updateCachedInspection(type, item) {
    try {
      const cached = localStorage.getItem(`cached_inspections_${type}`);
      let list = cached ? JSON.parse(cached) : [];
      const lightItem = { ...item };
      if (lightItem.photoUrl && typeof lightItem.photoUrl === 'string' && lightItem.photoUrl.startsWith('data:')) {
        delete lightItem.photoUrl;
      }
      const idx = list.findIndex(i => i.id === lightItem.id);
      if (idx >= 0) list[idx] = lightItem;
      else list.unshift(lightItem);
      safeSetLocalStorage(`cached_inspections_${type}`, list);
    } catch (e) {
      console.warn('Inspection cache update error:', e);
    }
  },

  // File & Photo Upload (Direct Optimized Base64 for Supabase Database)
  async uploadFile(file) {
    return new Promise((resolve) => {
      // If image, compress to lightweight Base64 to save database space and ensure ultra-fast sync
      if (file.type && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              const maxDim = 1024;
              let width = img.width;
              let height = img.height;
              if (width > height && width > maxDim) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else if (height > maxDim) {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(img, 0, 0, width, height);
              const base64Url = canvas.toDataURL('image/jpeg', 0.8);
              resolve({ success: true, fileUrl: base64Url, dataUrl: base64Url, filename: file.name });
            } catch (canvasErr) {
              resolve({ success: true, fileUrl: e.target.result, dataUrl: e.target.result, filename: file.name });
            }
          };
          img.onerror = () => {
            resolve({ success: true, fileUrl: e.target.result, dataUrl: e.target.result, filename: file.name });
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      } else {
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve({ success: true, fileUrl: reader.result, dataUrl: reader.result, filename: file.name });
        };
        reader.readAsDataURL(file);
      }
    });
  },

  // Goswara Summary (Parallel lightweight Supabase queries — ultra-fast & zero timeouts)
  async getGoswaraSummary(filters = {}, options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const params = new URLSearchParams();
    if (filters.officerId) params.append('officerId', filters.officerId);
    if (filters.block) params.append('block', filters.block);
    if (filters.panchayat) params.append('panchayat', filters.panchayat);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);
    if (filters.month) params.append('month', filters.month);

    // 1. Try Local Server ONLY if Supabase is not configured (avoids dead /api round-trip on Vercel/Android)
    if (shouldTryLocalServer()) {
      try {
        const res = await fetch(`${API_BASE}/reports/goswara?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          safeSetLocalStorage('cached_goswara', data);
          return data;
        }
      } catch (err) {
        console.warn('Backend server unavailable for goswara, calculating from available data:', err);
      }
    }

    // 2. Client-side Goswara computation (parallel light queries across all 8 types)
    try {
      const allInspections = [];
      const typeStats = { anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
      const panchayatMap = {};
      const failedTypes = [];
      const canonBlock = (b) => {
        if (!b) return '';
        if (matchBlock(b, 'फरसगांव')) return 'फरसगांव';
        if (matchBlock(b, 'बड़ेराजपुर')) return 'बड़ेराजपुर';
        if (matchBlock(b, 'केशकाल')) return 'केशकाल';
        if (matchBlock(b, 'कोण्डागांव')) return 'कोण्डागांव';
        if (matchBlock(b, 'माकडी')) return 'माकड़ी';
        return b;
      };
      const makePKey = (pName, blk) => `${canonBlock(blk)}::${pName}`;
      const activeBlockFilter = (filters.block && filters.block !== 'सभी विकासखण्ड' && filters.block !== 'समस्त विकासखण्ड') ? filters.block : '';

      // Determine target panchayats if filtering for officer or specific panchayat
      let targetPanchayats = null;
      if (filters.panchayat && filters.panchayat !== 'सभी ग्राम पंचायतें' && filters.panchayat !== 'समस्त पंचायतें') {
        targetPanchayats = [filters.panchayat];
      } else if (filters.panchayats && Array.isArray(filters.panchayats) && filters.panchayats.length > 0) {
        targetPanchayats = filters.panchayats;
      }

      if (targetPanchayats) {
        targetPanchayats.forEach(pName => {
          // IMPORTANT: Always prefer explicit filters.block over getBlockForPanchayat(pName)
          // because duplicate GP names exist across blocks (e.g., 'माकड़ी' in both कोण्डागांव and माकडी)!
          const blk = activeBlockFilter || getBlockForPanchayat(pName);
          const key = makePKey(pName, blk);
          panchayatMap[key] = { panchayat: pName, block: blk, total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
        });
      } else if (!filters.officerId && activeBlockFilter) {
        const blkPanchayats = getPanchayatsForBlock(activeBlockFilter);
        blkPanchayats.forEach(pName => {
          const key = makePKey(pName, activeBlockFilter);
          if (!panchayatMap[key]) {
            panchayatMap[key] = { panchayat: pName, block: activeBlockFilter, total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
          }
        });
      }

      const results = await Promise.all(
        INSPECTION_TYPES.map(async (type) => {
          try {
            const items = await this.getInspections(type, filters, { forceRefresh, throwOnError: true });
            return { type, items, ok: true };
          } catch (err) {
            failedTypes.push(type);
            const fallbackItems = await this.getInspections(type, filters, { forceRefresh: false, throwOnError: false });
            return { type, items: fallbackItems, ok: false };
          }
        })
      );

      for (const { type, items } of results) {
        let validItemsCount = 0;
        items.forEach(item => {
          const pName = item.panchayat || 'अन्य';
          if (targetPanchayats && !targetPanchayats.includes(pName)) {
            return;
          }
          const itemBlk = item.block || activeBlockFilter || getBlockForPanchayat(pName) || '';
          if (activeBlockFilter && !matchBlock(itemBlk, activeBlockFilter)) {
            return;
          }
          validItemsCount++;
          allInspections.push({ ...item, _type: type });
          const key = makePKey(pName, itemBlk);
          if (!panchayatMap[key]) {
            panchayatMap[key] = { panchayat: pName, block: itemBlk, total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
          }
          panchayatMap[key].total++;
          panchayatMap[key][type]++;
        });
        typeStats[type] = { count: validItemsCount, total: validItemsCount };
      }

      allInspections.sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0));

      let panchayatStats = Object.values(panchayatMap);
      if (targetPanchayats) {
        panchayatStats = panchayatStats.filter(p => targetPanchayats.includes(p.panchayat));
      }
      if (activeBlockFilter) {
        panchayatStats = panchayatStats.filter(p => {
          const blk = p.block || activeBlockFilter || getBlockForPanchayat(p.panchayat);
          return matchBlock(blk, activeBlockFilter);
        });
      }
      panchayatStats.sort((a, b) => b.total - a.total);

      const summary = {
        totalInspections: allInspections.length,
        typeStats,
        panchayatStats,
        recentInspections: allInspections.slice(0, 50),
        allInspections,
        failedTypes
      };
      // Store lightweight summary (without duplicating allInspections array into localStorage)
      safeSetLocalStorage('cached_goswara', {
        totalInspections: summary.totalInspections,
        typeStats: summary.typeStats,
        panchayatStats: summary.panchayatStats,
        recentInspections: summary.recentInspections,
        failedTypes
      });
      return summary;
    } catch (calcErr) {
      console.warn('Goswara computation error, using cached summary:', calcErr);
      try {
        const cached = localStorage.getItem('cached_goswara');
        return cached ? JSON.parse(cached) : { totalInspections: 0, typeStats: {}, panchayatStats: [], recentInspections: [], failedTypes: INSPECTION_TYPES };
      } catch (e) {
        return { totalInspections: 0, typeStats: {}, panchayatStats: [], recentInspections: [], failedTypes: INSPECTION_TYPES };
      }
    }
  },

  // Month-wise Goswara (all months up to now across all 8 categories, filling missing months/cells with 0)
  async getMonthlyGoswaraSummary(filters = {}, options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const blockFilter = (filters.block && filters.block !== 'सभी विकासखण्ड' && filters.block !== 'समस्त विकासखण्ड')
      ? filters.block
      : '';
    const panchayatFilter = (filters.panchayat && filters.panchayat !== 'सभी ग्राम पंचायतें' && filters.panchayat !== 'समस्त पंचायतें')
      ? filters.panchayat
      : '';

    // Always query without month filter so we get ALL months' records in one fast parallel sweep
    const baseFilters = {
      officerId: filters.officerId || '',
      officerMobile: filters.officerMobile || '',
      block: blockFilter,
      panchayat: panchayatFilter,
      panchayats: filters.panchayats || null
    };

    const failedTypes = [];
    const [officersList, ...results] = await Promise.all([
      this.getOfficers().catch(() => []),
      ...INSPECTION_TYPES.map(async (type) => {
        try {
          const items = await this.getInspections(type, baseFilters, { forceRefresh, throwOnError: true });
          return { type, items };
        } catch {
          failedTypes.push(type);
          const fallbackItems = await this.getInspections(type, baseFilters, { forceRefresh: false, throwOnError: false });
          return { type, items: fallbackItems };
        }
      })
    ]);

    const monthToSortable = (label) => {
      const norm = normalizeMonthString(label);
      const parts = norm.split(' ');
      const year = parseInt(parts[1], 10) || new Date().getFullYear();
      const idx = MONTH_NAMES.indexOf(parts[0]);
      return { year, monthIdx: idx >= 0 ? idx : 0, key: year * 12 + (idx >= 0 ? idx : 0), label: norm };
    };

    const allInspections = [];
    const foundMonthKeys = new Set();

    results.forEach(({ type, items }) => {
      (items || []).forEach(item => {
        const pName = item.panchayat || 'अन्य';
        const blk = item.block || getBlockForPanchayat(pName) || '';
        if (blockFilter && !matchBlock(blk, blockFilter)) return;
        if (panchayatFilter && pName !== panchayatFilter) return;

        const mLabel = normalizeMonthString(item.month, item.date || item.inspectionDate);
        const mObj = monthToSortable(mLabel);
        foundMonthKeys.add(mObj.key);
        allInspections.push({
          ...item,
          _type: type,
          _block: blk,
          _panchayat: pName,
          _monthLabel: mObj.label,
          _monthKey: mObj.key
        });
      });
    });

    // Build continuous chronological month list from earliest inspection month to current month (inclusive)
    const now = new Date();
    const currentKey = now.getFullYear() * 12 + now.getMonth();
    const minKey = foundMonthKeys.size > 0 ? Math.min(...foundMonthKeys, currentKey) : currentKey;
    const maxKey = foundMonthKeys.size > 0 ? Math.max(...foundMonthKeys, currentKey) : currentKey;

    const months = [];
    for (let k = minKey; k <= maxKey; k++) {
      const y = Math.floor(k / 12);
      const mIdx = k % 12;
      months.push(`${MONTH_NAMES[mIdx]} ${y}`);
    }

    // 1. Month × Category Summary
    const monthlyMap = {};
    months.forEach(m => {
      monthlyMap[m] = { month: m, total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
    });

    // 2. Block × Month Matrix
    const BLOCKS = ['फरसगांव', 'बड़ेराजपुर', 'केशकाल', 'कोण्डागांव', 'माकड़ी'];
    const blockMap = {};
    const targetBlocks = blockFilter
      ? BLOCKS.filter(b => matchBlock(b, blockFilter))
      : BLOCKS;
    targetBlocks.forEach(bName => {
      const monthCounts = {};
      months.forEach(m => { monthCounts[m] = 0; });
      blockMap[bName] = { block: bName, total: 0, months: monthCounts };
    });

    // 3. Panchayat × Month Matrix (keyed by block::panchayat so duplicate GP names like 'माकड़ी' stay separate!)
    const panchayatMap = {};
    const ensurePanchayat = (pName, blk) => {
      const resolvedBlk = blk || blockFilter || getBlockForPanchayat(pName) || '';
      const matchedBlk = BLOCKS.find(b => matchBlock(resolvedBlk, b)) || resolvedBlk;
      const key = `${matchedBlk}::${pName}`;
      if (!panchayatMap[key]) {
        const monthCounts = {};
        months.forEach(m => { monthCounts[m] = 0; });
        panchayatMap[key] = { panchayat: pName, block: matchedBlk, total: 0, months: monthCounts };
      }
      return panchayatMap[key];
    };

    if (panchayatFilter) {
      ensurePanchayat(panchayatFilter, blockFilter || getBlockForPanchayat(panchayatFilter));
    } else if (blockFilter) {
      getPanchayatsForBlock(blockFilter).forEach(pName => ensurePanchayat(pName, blockFilter));
    } else {
      BLOCKS.forEach(bName => {
        getPanchayatsForBlock(bName).forEach(pName => ensurePanchayat(pName, bName));
      });
    }

    // 4. Nodal Officer × Month Matrix (seed ALL officers in target block(s) so 0-inspection officers show 0)
    const officerMap = {};
    const mobileToOfficerId = {};
    (officersList || []).forEach(off => {
      if (!off || !off.id) return;
      if (filters.officerId && filters.officerId !== 'admin' && off.id !== filters.officerId) return;
      if (blockFilter && !matchBlock(off.block, blockFilter)) return;
      if (panchayatFilter) {
        const offPanchayats = Array.isArray(off.panchayats) ? off.panchayats : (off.panchayat ? [off.panchayat] : []);
        if (off.panchayat !== panchayatFilter && !offPanchayats.includes(panchayatFilter)) return;
      }
      const monthCounts = {};
      months.forEach(m => { monthCounts[m] = 0; });
      officerMap[off.id] = {
        officerId: off.id,
        sno: off.sno || 0,
        name: off.name || '',
        designation: off.designation || '',
        mobile: off.mobile || '',
        block: off.block || '',
        panchayat: off.panchayat || (Array.isArray(off.panchayats) ? off.panchayats.join(', ') : ''),
        panchayats: Array.isArray(off.panchayats) ? off.panchayats : (off.panchayat ? [off.panchayat] : []),
        total: 0,
        months: monthCounts
      };
      if (off.mobile) {
        mobileToOfficerId[String(off.mobile).trim()] = off.id;
      }
    });

    // Populate counts
    allInspections.forEach(rec => {
      const m = rec._monthLabel;
      const t = rec._type;
      if (monthlyMap[m]) {
        monthlyMap[m].total++;
        monthlyMap[m][t] = (monthlyMap[m][t] || 0) + 1;
      }

      const matchedBlock = BLOCKS.find(b => matchBlock(rec._block, b)) || rec._block || 'अन्य';
      if (blockMap[matchedBlock]) {
        blockMap[matchedBlock].total++;
        blockMap[matchedBlock].months[m] = (blockMap[matchedBlock].months[m] || 0) + 1;
      }

      const pEntry = ensurePanchayat(rec._panchayat, matchedBlock);
      pEntry.total++;
      pEntry.months[m] = (pEntry.months[m] || 0) + 1;

      const recOffId = rec.officerId || rec.officer_id || '';
      const recMob = String(rec.officerMobile || rec.officer_mobile || '').trim();
      const targetOffId = officerMap[recOffId] ? recOffId : (mobileToOfficerId[recMob] || null);
      if (targetOffId && officerMap[targetOffId]) {
        officerMap[targetOffId].total++;
        officerMap[targetOffId].months[m] = (officerMap[targetOffId].months[m] || 0) + 1;
      }
    });

    const monthlyStats = months.map(m => monthlyMap[m]);
    const blockStats = Object.values(blockMap);
    const panchayatStats = Object.values(panchayatMap).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return String(a.panchayat).localeCompare(String(b.panchayat), 'hi');
    });
    const officerStats = Object.values(officerMap).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return String(a.name).localeCompare(String(b.name), 'hi');
    });

    const grandTotals = {
      total: allInspections.length,
      anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0,
      months: {}
    };
    months.forEach(m => {
      grandTotals.months[m] = monthlyMap[m].total;
      INSPECTION_TYPES.forEach(t => {
        grandTotals[t] += (monthlyMap[m][t] || 0);
      });
    });

    return {
      months,
      monthlyStats,
      blockStats,
      panchayatStats,
      officerStats,
      grandTotals,
      totalInspections: allInspections.length,
      failedTypes
    };
  },

  getExcelExportUrl(filters = {}) {
    const params = new URLSearchParams();
    if (filters.officerId) params.append('officerId', filters.officerId);
    if (filters.block) params.append('block', filters.block);
    if (filters.panchayat) params.append('panchayat', filters.panchayat);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);
    return `${API_BASE}/reports/export-excel?${params.toString()}`;
  },

  // Admin Monthly Compliance Report (Parallel light queries + accurate block/month normalization)
  async getComplianceReport(filters = {}, options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const params = new URLSearchParams();
    if (filters.block) params.append('block', filters.block);
    if (filters.month) params.append('month', filters.month);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);

    const cacheKey = `cached_compliance_${filters.block || 'all'}_${filters.month || 'all'}_${filters.startDate || ''}_${filters.endDate || ''}`;

    // 1. Try Local Server ONLY if Supabase is not configured
    if (shouldTryLocalServer()) {
      try {
        const res = await fetch(`${API_BASE}/reports/compliance?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          safeSetLocalStorage(cacheKey, data);
          return data;
        }
      } catch (err) {
        console.warn('Backend unavailable, calculating compliance report on client:', err);
      }
    }

    // 2. Client-side Compliance computation (parallel Supabase light queries)
    try {
      const targetMonth = (filters.month || getCurrentMonthString()).trim();
      const targetBlock = filters.block && filters.block !== 'सभी विकासखण्ड' && filters.block !== 'समस्त विकासखण्ड' ? filters.block : null;

      const [officers, ...inspectionLists] = await Promise.all([
        this.getOfficers(),
        ...INSPECTION_TYPES.map(type => this.getInspections(type, {}, { forceRefresh }))
      ]);

      let filteredOfficers = officers;
      if (targetBlock) {
        filteredOfficers = officers.filter(o => matchBlock(o.block, targetBlock));
      }

      const officerInspections = {};
      const typeStats = { anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
      let totalInspections = 0;

      INSPECTION_TYPES.forEach((type, idx) => {
        const list = inspectionLists[idx] || [];
        list.forEach(item => {
          const itemDate = item.date || item.inspectionDate || '';
          const matchesDateRange = (!filters.startDate || (itemDate && itemDate >= filters.startDate)) &&
                                   (!filters.endDate || (itemDate && itemDate <= filters.endDate));
          const matchesMonth = (filters.startDate || filters.endDate)
            ? true
            : (!targetMonth || monthsMatch(item.month, targetMonth, itemDate));
          const matchesBlock = !targetBlock || matchBlock(item.block || getBlockForPanchayat(item.panchayat), targetBlock);

          if (matchesMonth && matchesBlock && matchesDateRange) {
            const offId = item.officerId || (item.officerMobile ? `mob-${item.officerMobile}` : null);
            if (offId) {
              if (!officerInspections[offId]) {
                officerInspections[offId] = { count: 0, types: {}, inspections: [] };
              }
              officerInspections[offId].count++;
              officerInspections[offId].types[type] = (officerInspections[offId].types[type] || 0) + 1;
              officerInspections[offId].inspections.push(item);
            }
            totalInspections++;
            typeStats[type] = (typeStats[type] || 0) + 1;
          }
        });
      });

      const completedList = [];
      const pendingList = [];
      const allOfficers = [];

      filteredOfficers.forEach(officer => {
        const offId = officer.id;
        const offMobKey = officer.mobile ? `mob-${officer.mobile}` : null;
        const byId = officerInspections[offId];
        const byMob = offMobKey ? officerInspections[offMobKey] : null;
        const inspData = byId || byMob || { count: 0, types: {}, inspections: [] };
        const hasDone = inspData.count > 0;

        const record = {
          officerId: officer.id,
          sno: officer.sno,
          name: officer.name,
          designation: officer.designation,
          mobile: officer.mobile,
          block: officer.block,
          panchayat: officer.panchayat,
          panchayats: officer.panchayats || [officer.panchayat],
          hasInspected: hasDone,
          inspectionCount: inspData.count,
          inspectedTypes: Object.keys(inspData.types),
          typeBreakdown: inspData.types,
          lastInspectionDate: inspData.inspections.length > 0 ? (inspData.inspections[0].date || '') : null
        };

        allOfficers.push(record);
        if (hasDone) completedList.push(record);
        else pendingList.push(record);
      });

      const totalOfficers = filteredOfficers.length;
      const completedCount = completedList.length;
      const pendingCount = pendingList.length;
      const completionRate = totalOfficers > 0 ? Math.round((completedCount / totalOfficers) * 100) : 0;

      const result = {
        success: true,
        summary: {
          totalOfficers,
          completedCount,
          pendingCount,
          completionRate,
          totalInspections,
          typeStats,
          selectedMonth: targetMonth,
          selectedBlock: targetBlock || 'सभी विकासखण्ड'
        },
        completedList,
        pendingList,
        allOfficers
      };

      safeSetLocalStorage(cacheKey, result);
      return result;
    } catch (e) {
      console.warn('Error calculating compliance:', e);
      try {
        const cached = localStorage.getItem(cacheKey);
        return cached ? JSON.parse(cached) : {
          success: false,
          summary: { totalOfficers: 0, completedCount: 0, pendingCount: 0, completionRate: 0, totalInspections: 0, typeStats: {} },
          completedList: [],
          pendingList: [],
          allOfficers: []
        };
      } catch {
        return {
          success: false,
          summary: { totalOfficers: 0, completedCount: 0, pendingCount: 0, completionRate: 0, totalInspections: 0, typeStats: {} },
          completedList: [],
          pendingList: [],
          allOfficers: []
        };
      }
    }
  },

  getComplianceExcelUrl(filters = {}) {
    const params = new URLSearchParams();
    if (filters.block) params.append('block', filters.block);
    if (filters.month) params.append('month', filters.month);
    return `${API_BASE}/reports/export-compliance-excel?${params.toString()}`;
  },

  // Offline Draft Management
  getOfflineDrafts(type = null) {
    const raw = localStorage.getItem('nodal_offline_drafts');
    const all = raw ? JSON.parse(raw) : [];
    if (type) {
      return all.filter(d => d._inspectionType === type);
    }
    return all;
  },

  saveOfflineDraft(type, data) {
    const drafts = this.getOfflineDrafts();
    const draftId = data.draftId || data.id || `draft-${Date.now()}`;
    const currentOff = this.getCurrentOfficer();
    const activeMonth = data.month || currentOff?.selectedMonth || (data.date ? dateToMonthString(data.date) : getCurrentMonthString());
    const draftItem = {
      ...data,
      month: activeMonth,
      id: draftId,
      draftId: draftId,
      _inspectionType: type,
      _isDraft: true,
      createdAt: data.createdAt || new Date().toISOString()
    };
    const idx = drafts.findIndex(d => d.id === draftId);
    if (idx >= 0) {
      drafts[idx] = draftItem;
    } else {
      drafts.unshift(draftItem);
    }
    localStorage.setItem('nodal_offline_drafts', JSON.stringify(drafts));
    return draftItem;
  },

  removeOfflineDraft(type, draftId) {
    let drafts = this.getOfflineDrafts();
    drafts = drafts.filter(d => d.id !== draftId && d.draftId !== draftId);
    localStorage.setItem('nodal_offline_drafts', JSON.stringify(drafts));
  },

  async syncOfflineDrafts() {
    const drafts = this.getOfflineDrafts();
    if (drafts.length === 0) return { synced: 0, failed: 0 };
    let synced = 0;
    let failed = 0;
    for (const draft of drafts) {
      try {
        const type = draft._inspectionType;
        const payload = { ...draft };
        delete payload._inspectionType;
        delete payload._isDraft;
        delete payload.draftId;

        const res = await this.saveInspection(type, payload);
        if (res && res.success && !res.isOffline) {
          this.removeOfflineDraft(type, draft.id);
          synced++;
        } else {
          failed++;
        }
      } catch (e) {
        failed++;
      }
    }
    return { synced, failed };
  }
};

import * as XLSX from 'xlsx';
import { API } from '../api';
import { matchBlock, getBlockForPanchayat } from '../constants';

function extractTip(r) {
  if (!r) return '';
  if (r.remarks && typeof r.remarks === 'string' && r.remarks.trim()) return r.remarks.trim();
  if (r.inspectionSummary && typeof r.inspectionSummary === 'string' && r.inspectionSummary.trim()) return r.inspectionSummary.trim();
  if (r.academicRemarks && typeof r.academicRemarks === 'string' && r.academicRemarks.trim()) return r.academicRemarks.trim();
  if (r.complaints && typeof r.complaints === 'string' && r.complaints.trim()) return r.complaints.trim();
  if (Array.isArray(r.academicNotes)) {
    const valid = r.academicNotes.filter(n => n && n.trim());
    if (valid.length > 0) return valid.join('; ');
  }
  return 'निरंक';
}

export async function exportGoswaraToExcelClient(filters = {}) {
  const wb = XLSX.utils.book_new();

  const goswara = await API.getGoswaraSummary(filters);
  const pStats = goswara.panchayatStats || [];

  const dateText = filters.month
    ? `माह: ${filters.month} • दिनांक: ${new Date().toLocaleDateString('hi-IN')}`
    : (filters.startDate || filters.endDate
      ? `दिनांक: ${filters.startDate || 'प्रारंभ'} से ${filters.endDate || 'आज तक'}`
      : `दिनांक: ${new Date().toLocaleDateString('hi-IN')}`);
  const isAllBlocks = !filters.block || filters.block === 'सभी विकासखण्ड' || filters.block === 'समस्त विकासखण्ड';
  const blockTitleText = !isAllBlocks ? `विकासखण्ड: ${filters.block}` : 'समस्त विकासखण्ड';
  const officerTitleText = filters.officerName ? ` • नोडल अधिकारी: ${filters.officerName}` : '';

  const BLOCKS = ['फरसगांव', 'बड़ेराजपुर', 'केशकाल', 'कोण्डागांव', 'माकड़ी'];

  // 1. Goswara Summary Sheet
  const summaryRows = [
    ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
    ['नोडल अधिकारियों द्वारा क्षेत्रीय निरीक्षण का मासिक / पाक्षिक गोसवारा प्रतिवेदन'],
    [`${blockTitleText}${officerTitleText} • ${dateText}`],
    ['ग्राम पंचायतवार समेकित गोसवारा'],
    [''],
    ['क्र.', 'विकासखण्ड', 'ग्राम पंचायत / स्थल', 'कुल निरीक्षण', 'आंगनबाड़ी', 'शाला', 'छात्रावास', 'उचित मूल्य दुकान', 'ग्राम चौपाल', 'स्वास्थ्य केन्द्र', 'पीएम आवास', 'निर्माण कार्य']
  ];

  if (isAllBlocks) {
    let globalIndex = 1;
    let grandTotals = { total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };

    BLOCKS.forEach(bName => {
      const blockPanchayats = pStats.filter(p => {
        const blk = p.block || getBlockForPanchayat(p.panchayat);
        return matchBlock(blk, bName);
      });

      if (blockPanchayats.length > 0) {
        summaryRows.push(['', `📍 विकासखण्ड: ${bName}`, '', '', '', '', '', '', '', '', '', '']);
        let bTot = { total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };

        blockPanchayats.forEach(p => {
          bTot.total += (Number(p.total) || 0);
          bTot.anganwadi += (Number(p.anganwadi) || 0);
          bTot.school += (Number(p.school) || 0);
          bTot.hostel += (Number(p.hostel) || 0);
          bTot.pds += (Number(p.pds) || 0);
          bTot.chaupal += (Number(p.chaupal) || 0);
          bTot.health += (Number(p.health) || 0);
          bTot.awas += (Number(p.awas) || 0);
          bTot.nirman += (Number(p.nirman) || 0);

          summaryRows.push([
            globalIndex++,
            bName,
            p.panchayat || '',
            p.total || 0,
            p.anganwadi || 0,
            p.school || 0,
            p.hostel || 0,
            p.pds || 0,
            p.chaupal || 0,
            p.health || 0,
            p.awas || 0,
            p.nirman || 0
          ]);
        });

        // Block subtotal
        summaryRows.push([
          '',
          `योग (विकासखण्ड ${bName})`,
          '',
          bTot.total,
          bTot.anganwadi,
          bTot.school,
          bTot.hostel,
          bTot.pds,
          bTot.chaupal,
          bTot.health,
          bTot.awas,
          bTot.nirman
        ]);

        grandTotals.total += bTot.total;
        grandTotals.anganwadi += bTot.anganwadi;
        grandTotals.school += bTot.school;
        grandTotals.hostel += bTot.hostel;
        grandTotals.pds += bTot.pds;
        grandTotals.chaupal += bTot.chaupal;
        grandTotals.health += bTot.health;
        grandTotals.awas += bTot.awas;
        grandTotals.nirman += bTot.nirman;
      }
    });

    // Grand total row
    summaryRows.push([
      '',
      'महायोग (समस्त विकासखण्ड)',
      '',
      grandTotals.total,
      grandTotals.anganwadi,
      grandTotals.school,
      grandTotals.hostel,
      grandTotals.pds,
      grandTotals.chaupal,
      grandTotals.health,
      grandTotals.awas,
      grandTotals.nirman
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'समेकित गोसवारा');

    // Separate sheets for each block
    BLOCKS.forEach(bName => {
      const blockPanchayats = pStats.filter(p => {
        const blk = p.block || getBlockForPanchayat(p.panchayat);
        return matchBlock(blk, bName);
      });

      const bSheetRows = [
        ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
        ['नोडल अधिकारियों द्वारा क्षेत्रीय निरीक्षण का मासिक / पाक्षिक गोसवारा प्रतिवेदन'],
        [`विकासखण्ड: ${bName} • ${dateText}`],
        ['ग्राम पंचायतवार समेकित गोसवारा'],
        [''],
        ['क्र.', 'ग्राम पंचायत', 'कुल निरीक्षण', 'आंगनबाड़ी', 'शाला', 'छात्रावास', 'उचित मूल्य दुकान', 'ग्राम चौपाल', 'स्वास्थ्य केन्द्र', 'पीएम आवास', 'निर्माण कार्य']
      ];

      let bTot = { total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
      blockPanchayats.forEach((p, idx) => {
        bTot.total += (Number(p.total) || 0);
        bTot.anganwadi += (Number(p.anganwadi) || 0);
        bTot.school += (Number(p.school) || 0);
        bTot.hostel += (Number(p.hostel) || 0);
        bTot.pds += (Number(p.pds) || 0);
        bTot.chaupal += (Number(p.chaupal) || 0);
        bTot.health += (Number(p.health) || 0);
        bTot.awas += (Number(p.awas) || 0);
        bTot.nirman += (Number(p.nirman) || 0);

        bSheetRows.push([
          idx + 1,
          p.panchayat || '',
          p.total || 0,
          p.anganwadi || 0,
          p.school || 0,
          p.hostel || 0,
          p.pds || 0,
          p.chaupal || 0,
          p.health || 0,
          p.awas || 0,
          p.nirman || 0
        ]);
      });

      bSheetRows.push([
        '',
        `योग (विकासखण्ड ${bName})`,
        bTot.total,
        bTot.anganwadi,
        bTot.school,
        bTot.hostel,
        bTot.pds,
        bTot.chaupal,
        bTot.health,
        bTot.awas,
        bTot.nirman
      ]);

      const wsBlock = XLSX.utils.aoa_to_sheet(bSheetRows);
      XLSX.utils.book_append_sheet(wb, wsBlock, `गोसवारा-${bName}`);
    });
  } else {
    // Single block chosen
    const bName = filters.block;
    let bTot = { total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
    const targetBlockPanchayats = pStats.filter(p => {
      const blk = p.block || getBlockForPanchayat(p.panchayat);
      return matchBlock(blk, bName);
    });
    const listToExport = targetBlockPanchayats.length > 0 ? targetBlockPanchayats : pStats;
    listToExport.forEach((p, idx) => {
      bTot.total += (Number(p.total) || 0);
      bTot.anganwadi += (Number(p.anganwadi) || 0);
      bTot.school += (Number(p.school) || 0);
      bTot.hostel += (Number(p.hostel) || 0);
      bTot.pds += (Number(p.pds) || 0);
      bTot.chaupal += (Number(p.chaupal) || 0);
      bTot.health += (Number(p.health) || 0);
      bTot.awas += (Number(p.awas) || 0);
      bTot.nirman += (Number(p.nirman) || 0);

      summaryRows.push([
        idx + 1,
        bName,
        p.panchayat || '',
        p.total || 0,
        p.anganwadi || 0,
        p.school || 0,
        p.hostel || 0,
        p.pds || 0,
        p.chaupal || 0,
        p.health || 0,
        p.awas || 0,
        p.nirman || 0
      ]);
    });

    summaryRows.push([
      '',
      `योग (विकासखण्ड ${bName})`,
      '',
      bTot.total,
      bTot.anganwadi,
      bTot.school,
      bTot.hostel,
      bTot.pds,
      bTot.chaupal,
      bTot.health,
      bTot.awas,
      bTot.nirman
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, `गोसवारा-${bName}`);
  }

  // Fetch all 8 categories + officers list in parallel (chunked, zero base64 photos)
  const [officersList, anganwadi, school, hostel, pds, chaupal, health, awas, nirman] = await Promise.all([
    API.getOfficers().catch(() => []),
    API.getInspectionsForExcel('anganwadi', filters),
    API.getInspectionsForExcel('school', filters),
    API.getInspectionsForExcel('hostel', filters),
    API.getInspectionsForExcel('pds', filters),
    API.getInspectionsForExcel('chaupal', filters),
    API.getInspectionsForExcel('health', filters),
    API.getInspectionsForExcel('awas', filters),
    API.getInspectionsForExcel('nirman', filters),
  ]);

  // Nodal Officer-wise Goswara Sheet
  {
    const offMap = {};
    const mobToId = {};
    const pFilter = (filters.panchayat && filters.panchayat !== 'सभी ग्राम पंचायतें' && filters.panchayat !== 'समस्त पंचायतें') ? filters.panchayat : '';
    const onlyOffId = (filters.officerId && filters.officerId !== 'admin') ? filters.officerId : '';

    (officersList || []).forEach(o => {
      if (!o || !o.id) return;
      if (onlyOffId && o.id !== onlyOffId) return;
      if (!isAllBlocks && !matchBlock(o.block, filters.block)) return;
      const oPanchs = Array.isArray(o.panchayats) ? o.panchayats : (o.panchayat ? [o.panchayat] : []);
      if (pFilter && o.panchayat !== pFilter && !oPanchs.includes(pFilter)) return;
      offMap[o.id] = {
        name: o.name || '', designation: o.designation || '', mobile: o.mobile || '',
        block: o.block || '', panchayat: o.panchayat || oPanchs.join(', '),
        total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0
      };
      if (o.mobile) mobToId[String(o.mobile).trim()] = o.id;
    });

    const catLists = [
      ['anganwadi', anganwadi], ['school', school], ['hostel', hostel], ['pds', pds],
      ['chaupal', chaupal], ['health', health], ['awas', awas], ['nirman', nirman]
    ];
    catLists.forEach(([key, arr]) => {
      (arr || []).forEach(r => {
        const rid = r.officerId || r.officer_id || '';
        const rmob = String(r.officerMobile || r.officer_mobile || '').trim();
        let targetKey = offMap[rid] ? rid : (mobToId[rmob] || null);
        if (!targetKey) {
          targetKey = rid || (rmob ? `mob-${rmob}` : `name-${r.officerName || 'अज्ञात'}`);
          if (!offMap[targetKey]) {
            offMap[targetKey] = {
              name: r.officerName || 'अज्ञात अधिकारी', designation: r.officerDesignation || '', mobile: rmob,
              block: r.block || getBlockForPanchayat(r.panchayat) || '', panchayat: r.panchayat || '',
              total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0
            };
          }
        }
        offMap[targetKey].total++;
        offMap[targetKey][key]++;
      });
    });

    const offRowsList = Object.values(offMap).sort((a, b) => (b.total - a.total) || (a.name || '').localeCompare(b.name || '', 'hi'));
    const offSheetRows = [
      ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
      ['नोडल अधिकारीवार समेकित निरीक्षण गोसवारा प्रतिवेदन'],
      [`${blockTitleText}${officerTitleText} • ${dateText}`],
      [''],
      ['क्र.', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'कुल निरीक्षण', 'आंगनबाड़ी', 'शाला', 'छात्रावास', 'उचित मूल्य दुकान', 'ग्राम चौपाल', 'स्वास्थ्य केन्द्र', 'पीएम आवास', 'निर्माण कार्य']
    ];
    const oTot = { total: 0, anganwadi: 0, school: 0, hostel: 0, pds: 0, chaupal: 0, health: 0, awas: 0, nirman: 0 };
    offRowsList.forEach((o, idx) => {
      ['total', 'anganwadi', 'school', 'hostel', 'pds', 'chaupal', 'health', 'awas', 'nirman'].forEach(k => { oTot[k] += (o[k] || 0); });
      offSheetRows.push([
        idx + 1, o.name, o.designation, o.mobile, o.block, o.panchayat,
        o.total, o.anganwadi, o.school, o.hostel, o.pds, o.chaupal, o.health, o.awas, o.nirman
      ]);
    });
    offSheetRows.push([
      '', `महायोग (${offRowsList.length} नोडल अधिकारी)`, '', '', '', '',
      oTot.total, oTot.anganwadi, oTot.school, oTot.hostel, oTot.pds, oTot.chaupal, oTot.health, oTot.awas, oTot.nirman
    ]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(offSheetRows), 'नोडल अधिकारीवार गोसवारा');
  }

  // 2. Anganwadi Sheet
  const anganwadiRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'आंगनबाड़ी केन्द्र का नाम', 'कार्यकर्ता का नाम', '06 माह से 03 वर्ष बच्चे', '03 से 06 वर्ष बच्चे', 'गर्भवती महिलाएं', 'शिशुवती महिलाएं', '11-14 वर्ष शाला त्यागी', 'कुल दर्ज हितग्राही', 'NRC में बच्चों की संख्या', 'NRC हेतु टीप', 'राशन वितरण स्थिति', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  anganwadi.forEach((r, idx) => {
    const ben = typeof r.beneficiaries === 'string' ? (() => { try { return JSON.parse(r.beneficiaries); } catch { return {}; } })() : (r.beneficiaries || {});
    anganwadiRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.centerName || '', r.workerName || '',
      ben.age06m3y || 0, ben.age3y6y || 0, ben.pregnant || 0, ben.lactating || 0, ben.adolescentGirls || 0, ben.total || 0,
      r.nrcChildrenCount || 0, r.nrcRemarks || '',
      r.rationStatus || 'नियमित', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(anganwadiRows), 'aaganbadi nirkchan');

  // 3. School Sheet
  const schoolRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'शाला का नाम', 'स्तर', 'प्रधान पाठक का नाम', 'कुल दर्ज छात्र', 'उपस्थित छात्र', 'कुल शिक्षक', 'उपस्थित शिक्षक', 'मध्यान्ह भोजन स्थिति', 'पेयजल सुविधा', 'शौचालय स्थिति', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  school.forEach((r, idx) => {
    schoolRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.schoolName || '', r.schoolLevel || '', r.headmasterName || '',
      r.totalEnrolled || 0, r.presentToday || 0, r.totalTeachers || 0, r.presentTeachers || 0,
      r.mdmStatus || '', r.drinkingWater || '', r.toiletStatus || '', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(schoolRows), 'shala nirkchan');

  // 4. Hostel Sheet
  const hostelRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'छात्रावास / आश्रम का नाम', 'अधीक्षक का नाम', 'स्वीकृत सीट', 'दर्ज छात्र/छात्रा', 'उपस्थित छात्र/छात्रा', 'भोजन गुणवत्ता', 'सुरक्षा व्यवस्था', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  hostel.forEach((r, idx) => {
    hostelRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.hostelName || '', r.superintendentName || '',
      r.sanctionedSeats || 0, r.enrolledStudents || 0, r.presentStudents || 0,
      r.foodQuality || '', r.securityStatus || '', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hostelRows), 'chatravas nirkchan');

  // 5. PDS Sheet
  const pdsRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'उचित मूल्य दुकान नाम / क्र.', 'संचालक एजेंसी', 'विक्रेता का नाम', 'कुल राशनकार्ड (APL+BPL)', 'दुकान खुलने की स्थिति', 'स्टॉक बोर्ड अद्यतन', 'तौल कांटा व गुणवत्ता', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  pds.forEach((r, idx) => {
    const cardsTotal = r.totalCards || ((Number(r.aplCards) || 0) + (Number(r.bplCards) || 0));
    const shopLabel = r.shopNumber || (r.shopName ? (r.shopId ? `${r.shopName} (आईडी: ${r.shopId})` : r.shopName) : (r.shopId || ''));
    pdsRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', shopLabel, r.agencyName || '', r.salesmanName || '',
      cardsTotal, r.isOpenRegularly || r.shopOpensRegularly || r.shopStatus || '',
      r.stockBoardUpdated || r.stockBeneficiaryListDisplayed || '',
      r.weighingScaleVerified || r.weightAndQualityOk || '', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pdsRows), 'PDS nirkchan');

  // 6. Chaupal Sheet
  const chaupalRows = [
    ['क्र.', 'चौपाल दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'ग्राम', 'कुल जनसंख्या', 'प्राप्त शिकायतें / मांग', 'निराकृत शिकायतें', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  chaupal.forEach((r, idx) => {
    chaupalRows.push([
      idx + 1, r.date || r.chaupalDate || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.village || '', r.populationTotal || r.population || 0,
      r.complaintsCount || 0, r.resolvedCount || 0, extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(chaupalRows), 'gram chopal');

  // 7. Health Sheet
  const healthRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'स्वास्थ्य संस्था का नाम', 'संस्था स्तर (उपकेन्द्र/PHC/CHC)', 'प्रभारी चिकित्सा अधिकारी / CHO', 'दवाओं की उपलब्धता', 'प्रसव सुविधा / संस्थागत प्रसव', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  health.forEach((r, idx) => {
    healthRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.healthCenterName || r.centerName || '', r.facilityLevel || r.centerType || '', r.inchargeName || '',
      r.medicineAvailability || r.essentialDrugsAvailable || '', r.deliveryFacility || r.institutionalDeliveries || '', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(healthRows), 'helth nirkchan');

  // 8. Awas Sheet
  const awasRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'ग्राम', 'हितग्राही का नाम', 'पिता/पति का नाम', 'स्वीकृति वर्ष', 'वर्तमान निर्माण स्तर', 'किश्त राशि / दिनांक / स्थिति', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  awas.forEach((r, idx) => {
    const instInfo = r.installmentStatus || [r.installmentAmount, r.installmentDate].filter(Boolean).join(' • ');
    awasRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.village || '', r.beneficiaryName || '', r.fatherHusbandName || r.fatherName || '',
      r.sanctionYear || '', r.constructionStage || r.currentStage || '', instInfo, extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(awasRows), 'awas nirkchan');

  // 9. Nirman Karya Sheet
  const nirmanRows = [
    ['क्र.', 'निरीक्षण दिनांक', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', 'ग्राम / कार्यस्थल', 'निर्माण कार्य का नाम', 'श्रेणी', 'योजना / मद', 'स्वीकृत राशि (लाख)', 'आहरित / व्यय राशि (लाख)', 'निर्माण एजेंसी', 'वर्तमान प्रगति स्तर', 'प्रगति %', 'कार्य स्थिति', 'गुणवत्ता रेटिंग', 'प्राक्कलन अनुरूप कार्य?', 'CIB सूचना पटल', 'उप अभियंता निरीक्षण?', 'मजदूरी भुगतान स्थिति', 'तराई व्यवस्था', 'टीप (निरीक्षणकर्ता की विस्तृत टिप्पणी एवं सुधार हेतु निर्देश)']
  ];
  nirman.forEach((r, idx) => {
    nirmanRows.push([
      idx + 1, r.date || '', r.officerName || '', r.officerDesignation || '', r.officerMobile || '',
      r.block || '', r.panchayat || '', r.village || '', r.workName || '', r.workCategory || '', r.schemeName || '',
      r.sanctionCost || '', r.expenditureCost || '', r.agencyName || '', r.currentStage || '',
      `${r.progressPercent || 0}%`, r.isWorkOngoing || 'चालू', r.qualityRating || '',
      r.isEstimateFollowed || 'हाँ', r.hasCibBoard || 'हाँ', r.hasSubEngineerInspection || 'हाँ',
      r.laborPaymentStatus || 'नियमित', r.hasCuringFacility || 'हाँ', extractTip(r)
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(nirmanRows), 'nirman karya');

  const safeOff = filters.officerName ? `_${String(filters.officerName).replace(/\s+/g, '_').slice(0, 20)}` : '';
  const fileName = `Nodal_Goswara_Report${safeOff}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export async function exportComplianceToExcelClient(filters = {}) {
  const data = await API.getComplianceReport(filters);
  const wb = XLSX.utils.book_new();

  // 1. Summary Sheet
  const sum = data.summary || {};
  const dateStr = new Date().toLocaleDateString('hi-IN');
  const summaryRows = [
    ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छ०ग०)'],
    ['माहवार निरीक्षण अनुपालन एवं समीक्षा प्रतिवेदन'],
    [`विकासखण्ड: ${sum.selectedBlock || filters.block || 'सभी विकासखण्ड'} • समीक्षा माह: ${sum.selectedMonth || filters.month || ''} • दिनांक: ${dateStr}`],
    [''],
    ['कुल नोडल अधिकारी', 'निरीक्षण पूर्ण करने वाले', 'लंबित नोडल अधिकारी', 'अनुपालन प्रतिशत (%)', 'कुल दर्ज निरीक्षण'],
    [sum.totalOfficers || 0, sum.completedCount || 0, sum.pendingCount || 0, `${sum.completionRate || 0}%`, sum.totalInspections || 0]
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'मासिक अनुपालन सारांश');

  // 2. Completed List
  const completedRows = [
    ['क्र.', 'अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'आवंटित ग्राम पंचायत', 'निरीक्षण संख्या', 'निरीक्षित क्षेत्र']
  ];
  (data.completedList || []).forEach((o, idx) => {
    completedRows.push([
      idx + 1, o.name, o.designation, o.mobile, o.block, o.panchayat || (o.panchayats ? o.panchayats.join(', ') : ''),
      o.inspectionCount, (o.inspectedTypes || []).join(', ')
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(completedRows), 'निरीक्षण पूर्ण करने वाले');

  // 3. Pending List
  const pendingRows = [
    ['क्र.', 'अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'आवंटित ग्राम पंचायत', 'स्थिति']
  ];
  (data.pendingList || []).forEach((o, idx) => {
    pendingRows.push([
      idx + 1, o.name, o.designation, o.mobile, o.block, o.panchayat || (o.panchayats ? o.panchayats.join(', ') : ''),
      'निरीक्षण नहीं किया (लंबित)'
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pendingRows), 'लंबित (निरीक्षण नहीं करने वाले)');

  const fileName = `Monthly_Compliance_Report_${(sum.selectedBlock || 'All')}_${(sum.selectedMonth || '2026').replace(/\s+/g, '_')}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export async function exportMonthlyGoswaraToExcelClient(monthlyData, filters = {}) {
  const data = monthlyData || await API.getMonthlyGoswaraSummary(filters);
  const wb = XLSX.utils.book_new();
  const months = data.months || [];
  const isAllBlocks = !filters.block || filters.block === 'सभी विकासखण्ड' || filters.block === 'समस्त विकासखण्ड';
  const blockLabel = isAllBlocks ? 'समस्त विकासखण्ड' : `विकासखण्ड: ${filters.block}`;
  const dateStr = new Date().toLocaleDateString('hi-IN');

  // 1. Month × Category Summary Sheet
  const mRows = [
    ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
    ['माहवार समेकित निरीक्षण गोसवारा प्रतिवेदन'],
    [`${blockLabel} • दिनांक: ${dateStr}`],
    [''],
    ['क्र.', 'माह', 'कुल निरीक्षण', 'आंगनबाड़ी', 'शाला', 'छात्रावास', 'राशन दुकान (PDS)', 'ग्राम चौपाल', 'स्वास्थ्य केन्द्र', 'पीएम आवास', 'निर्माण कार्य']
  ];
  (data.monthlyStats || []).forEach((row, idx) => {
    mRows.push([
      idx + 1, row.month, row.total || 0,
      row.anganwadi || 0, row.school || 0, row.hostel || 0, row.pds || 0,
      row.chaupal || 0, row.health || 0, row.awas || 0, row.nirman || 0
    ]);
  });
  const gt = data.grandTotals || {};
  mRows.push([
    '', 'महायोग', gt.total || 0,
    gt.anganwadi || 0, gt.school || 0, gt.hostel || 0, gt.pds || 0,
    gt.chaupal || 0, gt.health || 0, gt.awas || 0, gt.nirman || 0
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mRows), 'माहवार सारांश');

  // 2. Block × Month Sheet
  if (isAllBlocks && (data.blockStats || []).length > 0) {
    const bRows = [
      ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
      ['विकासखण्डवार माहवार निरीक्षण गोसवारा'],
      [`${blockLabel} • दिनांक: ${dateStr}`],
      [''],
      ['क्र.', 'विकासखण्ड', ...months, 'कुल योग']
    ];
    data.blockStats.forEach((b, idx) => {
      bRows.push([idx + 1, b.block, ...months.map(m => b.months?.[m] || 0), b.total || 0]);
    });
    bRows.push(['', 'महायोग', ...months.map(m => gt.months?.[m] || 0), gt.total || 0]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(bRows), 'विकासखण्डवार माहवार');
  }

  // 3. Panchayat × Month Sheet
  const pRows = [
    ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
    ['ग्राम पंचायतवार माहवार निरीक्षण गोसवारा'],
    [`${blockLabel} • दिनांक: ${dateStr}`],
    [''],
    ['क्र.', 'विकासखण्ड', 'ग्राम पंचायत', ...months, 'कुल योग']
  ];
  (data.panchayatStats || []).forEach((p, idx) => {
    pRows.push([idx + 1, p.block || '', p.panchayat || '', ...months.map(m => p.months?.[m] || 0), p.total || 0]);
  });
  pRows.push(['', '', 'महायोग', ...months.map(m => gt.months?.[m] || 0), gt.total || 0]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pRows), 'पंचायतवार माहवार');

  // 4. Nodal Officer × Month Sheet
  if ((data.officerStats || []).length > 0) {
    const oRows = [
      ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
      ['नोडल अधिकारीवार माहवार निरीक्षण गोसवारा'],
      [`${blockLabel} • दिनांक: ${dateStr}`],
      [''],
      ['क्र.', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'ग्राम पंचायत', ...months, 'कुल योग']
    ];
    data.officerStats.forEach((o, idx) => {
      oRows.push([
        idx + 1, o.name || '', o.designation || '', o.mobile || '', o.block || '', o.panchayat || '',
        ...months.map(m => o.months?.[m] || 0), o.total || 0
      ]);
    });
    const oMonthTotals = months.map(m => data.officerStats.reduce((s, o) => s + (o.months?.[m] || 0), 0));
    const oGrandTotal = data.officerStats.reduce((s, o) => s + (o.total || 0), 0);
    oRows.push(['', 'महायोग', '', '', '', '', ...oMonthTotals, oGrandTotal]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(oRows), 'नोडलवार माहवार');
  }

  const safeBlk = isAllBlocks ? 'All_Blocks' : filters.block;
  XLSX.writeFile(wb, `Monthwise_Goswara_${safeBlk}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportOfficerMonthlyComplianceExcel(monthlyData, filters = {}) {
  const data = monthlyData || await API.getMonthlyGoswaraSummary(filters);
  const wb = XLSX.utils.book_new();
  const months = data.months || [];
  const officers = data.officerStats || [];
  const isAllBlocks = !filters.block || filters.block === 'सभी विकासखण्ड' || filters.block === 'समस्त विकासखण्ड';
  const blockLabel = isAllBlocks ? 'समस्त विकासखण्ड' : `विकासखण्ड: ${filters.block}`;
  const dateStr = new Date().toLocaleDateString('hi-IN');

  const rows = [
    ['कार्यालय कलेक्टर, जिला-कोण्डागांव (छत्तीसगढ़)'],
    ['नोडल अधिकारीवार माहवार निरीक्षण अनुपालन प्रतिवेदन'],
    [`${blockLabel} • दिनांक: ${dateStr}`],
    [''],
    ['क्र.', 'नोडल अधिकारी का नाम', 'पदनाम', 'मोबाइल', 'विकासखण्ड', 'आवंटित ग्राम पंचायत', ...months, 'कुल योग']
  ];
  officers.forEach((o, idx) => {
    rows.push([
      idx + 1, o.name || '', o.designation || '', o.mobile || '', o.block || '', o.panchayat || '',
      ...months.map(m => o.months?.[m] || 0), o.total || 0
    ]);
  });
  const mTotals = months.map(m => officers.reduce((s, o) => s + (o.months?.[m] || 0), 0));
  const gTotal = officers.reduce((s, o) => s + (o.total || 0), 0);
  rows.push(['', 'महायोग', '', '', '', '', ...mTotals, gTotal]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'नोडलवार माहवार समीक्षा');

  const safeBlk = isAllBlocks ? 'All_Blocks' : filters.block;
  XLSX.writeFile(wb, `Nodal_Monthwise_Compliance_${safeBlk}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

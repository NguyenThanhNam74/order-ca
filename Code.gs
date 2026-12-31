/**
 * ORDER DỊCH VỤ PHỤ TRỢ TẠI CẦU HÀNH KHÁCH T2 – ĐỘI CA – CẢNG HKQT NỘI BÀI  (v3 – 19/12/2026)
 * v3: form theo mẫu (Loại chuyến Đi/Đến, chọn CB theo vị trí đỗ từ ACDM, Điện 90/180KVA, giờ mở/đóng cấp, lượng nước %/lít/gallon)
 *
 * Chức năng:
 *   scan    : đọc ảnh thẻ HAN (Google Drive OCR) → trả Số thẻ, Họ tên, Đơn vị, Hạn thẻ
 *   submit  : lưu ảnh thẻ (Drive) + ghi Sheet + BOT gửi ngay vào nhóm Zalo CA2A (chưa tách nhóm: CA2)
 *   mine    : người order xem trạng thái các order của mình
 *   cancel  : người order hủy order của mình (BOT báo CA2A / CA2)
 *   list    : NV cầu xem danh sách order theo ngày (cần mã PIN)
 *   confirm : NV cầu TIẾP NHẬN / hoàn thành phiếu yêu cầu (BOT báo CA2A / CA2)
 *   Giao ca 07:30 & 19:30 (v23g, chạy trong vòng 5 phút dongBoViTriACDM): bản tin cuối ca → phiếu tồn → rà soát đầu ca
 *
 * Script Properties: APP_KEY, SHEET_ID, FOLDER_ID, ZALO_BOT_TOKEN, ZALO_CHAT_ID_CA2 (nhóm CA2 – Điều hành khai thác), ZALO_CHAT_ID_CA2A + ZALO_BOT_TOKEN_CA2A (nhóm CA2A – Tiếp nhận DV phụ trợ T2)
 *   v7: KHÔNG dùng PIN, không quản lý thẻ NV Đội Cầu. Chức năng tiếp nhận mở bằng LINK NỘI BỘ (mã STAFF_KEY tự sinh,
 *       nằm trong link tiếp nhận của tin BOT gửi nhóm CA2A / CA2 + Trực Đội). Chạy layLinkNoiBo() để lấy link.
 *       Sheet DS_NGUOI_YEU_CAU tự ghi người yêu cầu (hãng HK, PVMĐ, thợ máy) phục vụ kiểm soát và đối soát ERP module 07.
 *   v6: ZALO_CHAT_ID_TRUC_DOI (1 hoặc nhiều chat_id, cách nhau dấu phẩy) – Trực Đội: đầu mối tiếp nhận,
 *       tự chuyển tiếp/phân công cho NV nhóm CA2 (BOT KHÔNG gửi CA2)
 *                    FLIGHT_SHEET_ID (+ FLIGHT_SHEET_TAB) – sheet lịch bay ACDM có sẵn
 * Services (Dịch vụ nâng cao): bật "Drive API" (v3) để đọc thẻ.
 */

const TZ = 'Asia/Ho_Chi_Minh';
const SHEET_ORDER = 'ORDER_DICH_VU';
const SHEET_SUM = 'TONG_HOP';

const HEADERS = [
  'Mã phiếu YC', 'Thời gian gửi', 'Số thẻ', 'Họ tên người yêu cầu', 'Đơn vị (trên thẻ)', 'Hạn thẻ', 'Nguồn tên/số thẻ',
  'Vai trò', 'Điện thoại', 'Ngày phục vụ', 'Cầu', 'Hãng',
  'CB đến', 'Chặng đến', 'CB đi', 'Chặng đi',
  'Điện - loại', 'Điện - từ', 'Điện - đến', 'Điện - phút',
  'Nước - loại', 'Nước - từ', 'Nước - đến', 'Nước - phút',
  'Khí - loại', 'Khí - từ', 'Khí - đến', 'Khí - phút',
  'Ghi chú', 'Ảnh thẻ (link)', 'Trạng thái', 'NV tiếp nhận', 'Thời gian tiếp nhận',
  'Zalo', 'Client ID', 'Chữ OCR', 'Thiết bị',
  'Loại chuyến', 'Route', 'Số ĐK tàu bay', 'Loại tàu bay', 'Nước - lượng', 'Nước - ĐV lượng', 'Nguồn chuyến bay',
  // v4 – vòng đời order, thực tế cấp, đối khớp ERP
  'Lịch sử', 'Thay thế cho', 'Lý do (hủy/sửa/không TH)',
  'TT Điện - loại', 'TT Điện - từ', 'TT Điện - đến', 'TT Điện - phút',
  'TT Nước - loại', 'TT Nước - lượng', 'TT Nước - ĐV',
  'TT Khí - loại', 'TT Khí - từ', 'TT Khí - đến', 'TT Khí - phút',
  'Chênh lệch phiếu/thực tế', 'ERP đối khớp',
  // v6 – Trực Đội tiếp nhận; ghi nhận NV được phân công (không bắt buộc)
  'NV được phân công', 'Thời gian phân công',
  // v8 – thiết bị cụ thể được yêu cầu (VD: GPU 17A, PCA 14B)
  'Điện - thiết bị', 'Khí - thiết bị',
  // v9 – ACDM đổi vị trí đỗ → phiếu tự chuyển theo
  'ACDM đổi vị trí',
  // v10 – cặp chuyến Turnaround (Đến → Đi cùng tàu) theo ACDM
  'Turnaround'
];
const SHEET_NV = 'DS_NV_CA2';
const SHEET_BAN = 'DS_HAN_CHE', SHEET_ERP = 'DOI_KHOP_ERP';
const BAN_HEADERS = ['Số thẻ', 'Họ tên', 'Lý do', 'Từ ngày', 'Đến ngày (trống = vô thời hạn)', 'Người thêm'];
const ACTIVE = ['Chờ tiếp nhận', 'Đã tiếp nhận', 'Hoàn thành', 'Cần rà soát'];   // v28m: 'Cần rà soát' = phiếu tồn quá 24 giờ, chỉ còn kiểm soát
const SVC_LIST = [['dien', 'Điện', 'GPU'], ['nuoc', 'Nước', 'PWS'], ['khi', 'Khí', 'PCA']];
const SHEET_FL = 'LICH_BAY_ACDM';
const FL_HEADERS = ['Ngày bay (dd/MM/yyyy)', 'Loại (Đi/Đến)', 'Số hiệu CB', 'Route', 'Giờ (STD/STA)', 'Vị trí đỗ', 'Số ĐK tàu bay', 'Loại tàu bay', 'Mã hãng'];
const C = {}; HEADERS.forEach((h, i) => C[h] = i);          // tên cột → chỉ số
const TRANG_THAI = ['Chờ tiếp nhận', 'Đã tiếp nhận', 'Hoàn thành', 'Hủy', 'Không thực hiện', 'Báo ảo', 'Cần rà soát'];
const CAU_T2 = [2, 3, 4, 5, 6, 7, 8, 12, 112, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33];   // 27 vị trí cầu (không có 29) + 112 = vị trí 12B (v30)
/** v30 (30/12/2026): vị trí 12B – KHÔNG có cầu hành khách, chỉ cấp NƯỚC (PWS). Mã nội bộ 112, hiển thị "12B"; ACDM ghi "12B". */
const VT_12B = 112;
const LOAI = { dien: ['90KVA', '180KVA', '360KVA'], nuoc: ['Under 200 seats', 'Above 200 seats'], khi: ['45T', '90T', '180T'] };
const DV_NUOC = ['%', 'lít', 'gallon'];

/**
 * DANH MỤC THIẾT BỊ PHỤ TRỢ T2 – theo Báo cáo TT KTG ngày 17/12/2026.
 * Mỗi vị trí: danh sách thiết bị { ma, cap } (cap = loại dịch vụ app cho chọn).
 * PWS: 31 thiết bị – 1 thiết bị tại 02–08, 12, 14–16, 19–22, 25–28, 30–33; nhánh A+B tại 17, 18, 23, 24 (bổ sung 19/12/2026).
 */
const TB_DANH_MUC = (() => {
  const g = {}, k = {};
  const add = (o, loai, cap, list) => list.forEach(x => {
    const m = x.match(/^(\d+)([AB]?)$/), c = +m[1];
    (o[c] = o[c] || []).push({ ma: loai + ' ' + String(c).padStart(2, '0') + m[2], cap: cap });
  });
  add(g, 'GPU', '90KVA', ['24A', '24B', '23A', '23B', '18A', '18B', '17A', '17B']);
  add(k, 'PCA', '45T', ['33', '32', '31', '30', '24A', '24B', '23A', '23B', '18A', '18B', '17A', '17B', '08', '07', '06', '05', '04', '03', '02']);   // 24/12/2026: 17/18/23/24 chỉ 1 ống 45T
  // v10 (22/12/2026): nhánh có 2 đầu cấp – GPU 14A/14B mỗi nhánh 2 cáp 90KVA; PCA 17A/B, 18A/B, 23A/B, 24A/B mỗi nhánh 2 ống 45T.
  // Chọn 1 cáp/ống → ghi loại 90KVA/45T; chọn cả 2 → ghi theo tổng 180KVA/90T (khớp ERP).
  const add2 = (o, loai, cap, capOng, list) => list.forEach(x => {
    const m = x.match(/^(\d+)([AB]?)$/), c = +m[1];
    (o[c] = o[c] || []).push({ ma: loai + ' ' + String(c).padStart(2, '0') + m[2], cap: cap, ong: 2, capOng: capOng });
  });
  add2(g, 'GPU', '180KVA', '90KVA', ['14A', '14B', '15B', '16B', '19B', '20B', '21B', '22B', '25B', '26B', '27B']);   // 23/12/2026: thêm 15–27
  add2(k, 'PCA', '90T', '45T', ['15B', '16B', '19B', '20B', '21B', '22B', '25B', '26B', '27B',                    // 23/12/2026: thêm 15–27
                                '12B', '14A', '14B', '28B']);                                                       // 23/12/2026: thêm 12, 14, 28
  const w = {};
  add(w, 'PWS', null, ['02', '03', '04', '05', '06', '07', '08', '12', '14', '15', '16', '17A', '17B', '18A', '18B', '19', '20', '21', '22',
                       '23A', '23B', '24A', '24B', '25', '26', '27', '28', '30', '31', '32', '33']);
  w[VT_12B] = [{ ma: 'PWS 12B', cap: null }];                                // v30: 12B chỉ có nước
  return { dien: g, khi: k, nuoc: w };
})();
const TEN_TB = { dien: 'GPU', khi: 'PCA', nuoc: 'PWS' };
/* Thiết bị có 2 đầu cấp (cáp/ống): công suất theo số đầu cấp chọn */
const capsOf_ = u => u.ong ? [u.capOng, u.cap] : [u.cap];
/* v17 (24/12/2026): công suất = CỘNG TỔNG số đầu cấp đã chọn (mỗi cáp GPU 90KVA, mỗi ống PCA 45T); chỉ cho 1, 2 hoặc 4 đầu */
const DAU_CAP_ = { dien: { 1: '90KVA', 2: '180KVA', 4: '360KVA' }, khi: { 1: '45T', 2: '90T', 4: '180T' } };
const headsOf_ = (k, loai) => +(Object.keys(DAU_CAP_[k] || {}).find(h => DAU_CAP_[k][h] === loai) || 0);
const soDau_ = u => u.ong || 1;
const capFor_ = (u, n) => u.ong ? (n >= 2 ? u.cap : u.capOng) : u.cap;
const dauCap_ = k => k === 'dien' ? 'cáp' : 'ống';
const tbStr_ = (k, u, n) => u.ma + (u.ong ? ' (' + n + ' ' + dauCap_(k) + ')' : '');
/** "PCA 17A (2 ống)" → { ma:'PCA 17A', n:2 } ; "GPU 20B" → { ma:'GPU 20B', n:0 } */
const tachTB_ = x => { const m = String(x).trim().match(/^(.*?)\s*\((\d)\s*(?:ống|cáp)\)$/); return m ? { ma: m[1].trim(), n: +m[2] } : { ma: String(x).trim(), n: 0 }; };

function P_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function appUrl_() { return P_('APP_URL') || 'https://phutro-nia.pages.dev/'; }

/** v5: "Order" → "Phiếu yêu cầu"; trạng thái Chờ/Đã xác nhận → Chờ/Đã tiếp nhận. Tự chạy 1 lần ở lần gọi đầu tiên sau khi triển khai. */
function ensureV5_() {
  if (P_('SCHEMA') === 'v10') return;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (P_('SCHEMA') === 'v10') return;
    const sh = getSheet_();
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    const last = sh.getLastRow();
    if (last > 1) {
      const col = sh.getRange(2, C['Trạng thái'] + 1, last - 1, 1), v = col.getValues();
      col.setValues(v.map(x => [x[0] === 'Chờ xác nhận' ? 'Chờ tiếp nhận' : x[0] === 'Đã xác nhận' ? 'Đã tiếp nhận' : x[0]]));
    }
    const rng = sh.getRange(2, C['Trạng thái'] + 1, 5000, 1);
    rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(TRANG_THAI, true).build());
    const rule = (t, c) => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(t).setBackground(c).setRanges([rng]).build();
    sh.setConditionalFormatRules([rule('Chờ tiếp nhận', '#fde3c8'), rule('Đã tiếp nhận', '#bbdefb'), rule('Hoàn thành', '#c8e6c9'),
      rule('Hủy', '#e0e0e0'), rule('Không thực hiện', '#d7ccc8'), rule('Báo ảo', '#ef9a9a')]);
    sh.getRange(2, C['Thời gian phân công'] + 1, 5000, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
    setupSummary_(ss);
    if (!ss.getSheetByName(SHEET_NV)) {                          // danh sách NV nhóm CA2 để Trực Đội chọn khi phân công
      const n = ss.insertSheet(SHEET_NV);
      n.getRange(1, 1, 1, 3).setValues([['Họ tên NV', 'Tổ / Kíp', 'Ghi chú']]).setFontWeight('bold').setBackground('#0b3a6e').setFontColor('#fff');
      n.setFrozenRows(1); n.setColumnWidth(1, 220);
    }
    PropertiesService.getScriptProperties().setProperty('SCHEMA', 'v10');
    console.log('Đã nâng cấp dữ liệu lên v6 (Trực Đội tiếp nhận & phân công).');
  } finally { lock.releaseLock(); }
}
function capNhatV5() { PropertiesService.getScriptProperties().deleteProperty('SCHEMA'); ensureV5_(); }
function capNhatV6() { capNhatV5(); }
function capNhatV7() { capNhatV5(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
/** Mở link /exec → hiện giao diện app (file HTML "index" trong project). Link /exec?api=1 → kiểm tra máy chủ. */
function doGet(e) {
  if (e && e.parameter && e.parameter.api) return json_({ ok: true, app: 'Phieu yeu cau dich vu phu tro - Doi CA NIA v5', cau: CAU_T2, loai: LOAI });
  // Link /exec (mã QR cũ) → chuyển sang app chính trên GitHub Pages để luôn dùng bản mới nhất.
  // Muốn mở giao diện cũ trong Apps Script: thêm ?local=1 vào cuối link.
  const appUrl = appUrl_() + (e && e.parameter && e.parameter.tn ? '#tn=' + e.parameter.tn : '');
  if (!(e && e.parameter && e.parameter.local)) {
    return HtmlService.createHtmlOutput(
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<div style="font-family:Arial,sans-serif;text-align:center;padding:40px 20px">' +
      '<h2 style="color:#0b3d6e">PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ – CẦU HÀNH KHÁCH T2</h2>' +
      '<p>Đang mở ứng dụng... / Opening the app...</p>' +
      '<a href="' + appUrl + '" target="_top" style="display:inline-block;margin-top:16px;padding:16px 28px;background:#1e5fb3;color:#fff;border-radius:12px;font-size:18px;font-weight:bold;text-decoration:none">📲 MỞ ỨNG DỤNG / OPEN APP</a>' +
      '<p style="color:#888;font-size:13px;margin-top:24px">Lưu link này: ' + appUrl + '</p></div>' +
      '<script>try{window.top.location.href=' + JSON.stringify(appUrl) + '}catch(e){}</script>')
      .setTitle('Phiếu yêu cầu dịch vụ phụ trợ – Cầu hành khách T2')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Phiếu yêu cầu dịch vụ phụ trợ – Cầu hành khách T2')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ======================= ĐIỀU PHỐI ======================= */
function doPost(e) {   // dùng khi app chạy ở nơi khác (GitHub Pages)
  try { return json_(handle_(JSON.parse(e.postData.contents))); }
  catch (err) { console.error(err); return json_({ ok: false, error: String(err.message || err) }); }
}
function apiCall(body) {   // dùng khi app chạy ngay trong Apps Script (google.script.run)
  try { return JSON.stringify(handle_(JSON.parse(body))); }
  catch (err) { console.error(err); return JSON.stringify({ ok: false, error: String(err.message || err) }); }
}
function handle_(d) {
  try { ensureV5_(); } catch (e) { console.error(e); }
  if (d.action === 'pushFlights') return pushFlights_(d);          // máy cầu nối trong mạng Cảng đẩy lịch bay ACDM lên
  if (d.key !== P_('APP_KEY')) return { ok: false, error: 'Sai mã ứng dụng' };
  const staff = ['list', 'confirm', 'get', 'staffCheck', 'uqList', 'pcXem', 'pcLuu', 'pcDs', 'pcXoa'].indexOf(d.action) >= 0;   // v31: pc* = phân công tay
  if (staff && String(d.k || '') !== staffKey_())
    return { ok: false, error: 'NO_STAFF', msg: 'Máy này chưa mở chức năng tiếp nhận. Bấm link tiếp nhận trong tin BOT (nhóm CA2A / CA2 / Trực Đội) một lần.' };
  if (d.action === 'staffCheck') return { ok: true };
  if (/^admin/.test(d.action || '')) return admin_(d);                 // v27: trang quản trị (#admin) – tài khoản + mật khẩu
  switch (d.action) {
    case 'pcXem': return pcXem_(d);
    case 'pcLuu': case 'pcXoa': {                                   // v32b: lưu / xóa phân công phải có PIN ủy quyền (như Hủy phiếu)
      const a = xacThucUQ_(d); if (!a.ok) return a;
      d.nguoi = a.ten;
      return Object.assign(d.action === 'pcLuu' ? pcLuu_(d) : pcXoa_(d), a.tok ? { uqTok: a.tok, uqTen: a.ten } : {});
    }
    case 'pcDs':  return pcDs_();
    case 'nhietDo': return nhietDoAPI_(d);                         // v33: nhiệt độ dự báo / nhập tay cho cảnh báo PCA lạnh
    case 'ndTay': case 'ndXoa': {                                   // v33: Trực Đội nhập tay nhiệt độ thực tế (cần mã nội bộ + PIN)
      if (String(d.k || '') !== staffKey_()) return { ok: false, error: 'NO_STAFF', msg: 'Máy này chưa mở chức năng nội bộ.' };
      const a = xacThucUQ_(d); if (!a.ok) return a;
      return Object.assign(d.action === 'ndTay' ? ndTay_(d, a.ten) : ndXoa_(a.ten), a.tok ? { uqTok: a.tok, uqTen: a.ten } : {});
    }
    case 'scan':    return scanCard_(d.anhThe);
    case 'danhMuc': return { ok: true, dien: TB_DANH_MUC.dien, khi: TB_DANH_MUC.khi };
    case 'mine':    return listOrders_(r => cids_(r[C['Client ID']]).some(x => (d.clientIds || []).indexOf(x) >= 0), 30);   // gồm cả phiếu tự tạo khi ACDM đổi vị trí
    case 'cancel':  if (d.orderId && d.t && d.t !== huyTok_(d.orderId)) return { ok: false, error: 'Link hủy không hợp lệ' };
                    return d.orderId ? cancelByCard_(d) : cancel_(d.clientId, d.lyDo);
    case 'huyGet': {                                                  // v25: mở phiếu từ link hủy của hãng
      if (!d.orderId || d.t !== huyTok_(d.orderId)) return { ok: false, error: 'Link hủy không hợp lệ hoặc đã hết hiệu lực' };
      const x = listOrders_(r => r[0] === d.orderId, 1), it = (x.items || []).map(o => Object.assign({}, o));
      const mine = Array.isArray(d.mine) ? d.mine : [];
      it.forEach(o => { o.laNYC = !!o.clientId && cids_(o.clientId).some(x => mine.indexOf(x) >= 0); if (!o.laNYC) delete o.clientId; o.lichSu = ''; o.erp = ''; o.pc = ''; });   // v25a: không lộ Client ID, lịch sử qua link hủy
      return { ok: true, items: it };
    }
    case 'findFlight': return listOrders_(r => fmtD_(r[C['Ngày phục vụ']]) === d.ngay &&
                         [r[C['CB đi']], r[C['CB đến']]].filter(String).map(normCb_).indexOf(normCb_(d.cb)) >= 0 && ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) >= 0, 20, true);
    case 'get':     return Object.assign(listOrders_(r => r[0] === d.orderId, 1), { nvList: nvList_(), dangTruc: dangTrucAnToan_() }, d.canh ? { canh: canhPhieu_(d.orderId) } : {});
    case 'list':    return Object.assign(listOrders_(r => fmtD_(r[C['Ngày phục vụ']]) === d.date, 200), { nvList: nvList_(), dangTruc: dangTrucAnToan_() });
    case 'uqList':  return { ok: true, ds: dsUyQuyen_().filter(x => x.conHieuLuc && x.coPin).map(x => x.ten) };
    case 'confirm': {
      if (UQ_TT.indexOf(d.status) >= 0) {                             // v20: Hủy phiếu / Từ chối / Báo ảo – chỉ Trực Đội, người được ủy quyền (PIN)
        const a = xacThucUQ_(d); if (!a.ok) return a;
        const kq = confirm_(d.orderId, a.ten, d.status, d.thucTe, d.lyDo, d.phanCong);
        return Object.assign(kq, a.tok ? { uqTok: a.tok, uqTen: a.ten } : {});
      }
      return confirm_(d.orderId, d.nv, d.status, d.thucTe, d.lyDo, d.phanCong);
    }
    case 'flights': return flights_(d.ngay, d.cau, d.loai);
    default:        return submit_(d);
  }
}

/* ======================= 0. LINK NỘI BỘ ĐỘI CA (thay PIN) ======================= */
const normThe_ = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^HAN/, '');
/** Mã nội bộ tự sinh 1 lần, chỉ nằm trong link gửi nhóm CA2A / CA2 / Trực Đội – không phát cho hãng */
function staffKey_() {
  let k = P_('STAFF_KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 16); PropertiesService.getScriptProperties().setProperty('STAFF_KEY', k); }
  return k;
}
/** Chạy trong Apps Script để lấy link nội bộ cho NV Đội CA (mở 1 lần trên máy NV là có tab Tiếp nhận) */
function layLinkNoiBo() { console.log('Link nội bộ Đội CA: ' + appUrl_() + '#nv=' + staffKey_()); }
/** Đổi mã nội bộ (khi nghi lộ link): mọi máy NV phải bấm lại link tiếp nhận mới trong tin BOT */
function doiMaNoiBo() { PropertiesService.getScriptProperties().deleteProperty('STAFF_KEY'); layLinkNoiBo(); }

/* ======================= LỊCH TRỰC ĐỘI CA → DANH SÁCH NGƯỜI ĐANG TRONG CA ======================= */
// Sheet lịch trực (Script Property LICH_TRUC_ID để đổi). Tab theo tháng: "THÁNG 12.2026" (dự phòng "T12-26").
const LICH_TRUC_ID_MD = '1THzqL_5rwTIlO84ZCfYqO2N5EZNrssgpdUjO5ARIfho';
// Giờ ca (phút trong ngày): C1 08:00–16:00, C2 22:00–06:00, C3 07:30–19:30, C4 19:30–07:30
const CA_GIO = { C1: [480, 960], C2: [1320, 1800], C3: [450, 1170], C4: [1170, 1890] };
const LT_BIEN = 30;                                   // ±30 phút quanh giờ giao ca: hiện cả ca sắp vào / vừa ra
function tabLich_(ss, d) {
  const m = d.getMonth() + 1, y = d.getFullYear(), yy = String(y).slice(2), mm = pad2_(m);
  const names = ['THÁNG ' + m + '.' + y, 'THÁNG ' + mm + '.' + y, 'T' + mm + '-' + yy, 'T' + m + '-' + yy];
  for (const n of names) { const sh = ss.getSheetByName(n); if (sh) return sh; }
  return null;
}
/** Đọc 1 tab tháng → [{ten, ma, phan, ca:{ngày: 'C3-K2'}}] */
function docLich_(sh) {
  const v = sh.getDataRange().getDisplayValues(), out = [];
  let phan = '', cNgay = -1;
  v.forEach(r => {
    const a = String(r[0]).trim(), b = String(r[1]).trim();
    if (/^(I|II|III|IV|V|VI|VII|VIII)$/.test(a) && b) { phan = b; return; }
    const iN = r.findIndex(x => String(x).trim() === 'Ngày');
    if (iN >= 0 && /Họ/.test(r.join('|'))) { cNgay = iN; return; }
    const ten = String(r[2]).trim();
    if (cNgay < 0 || !ten || !/\d{4,}/.test(b)) return;
    const ca = {};
    for (let n = 1; n <= 31; n++) { const x = String(r[cNgay + n] || '').trim().toUpperCase(); if (x) ca[n] = x; }
    out.push({ ten: ten.replace(/\s*\(.*?\)\s*$/, ''), ma: b, phan: phan, ca: ca });
  });
  return out;
}
/** Danh sách người đang trong ca tại thời điểm now (mặc định hiện tại) */
function dangTruc_(now) {
  now = now || new Date();
  const key = 'dangTruc_' + Utilities.formatDate(now, TZ, 'yyyyMMddHH') + (now.getMinutes() < 30 ? 'a' : 'b');
  const cache = CacheService.getScriptCache(), c = cache.get(key);
  if (c) return JSON.parse(c);
  const ss = SpreadsheetApp.openById(P_('LICH_TRUC_ID') || LICH_TRUC_ID_MD);
  const homNay = new Date(now.getFullYear(), now.getMonth(), now.getDate()), homQua = new Date(homNay.getTime() - 864e5);
  const phut = now.getHours() * 60 + now.getMinutes(), lichThang = {}, kq = [];
  const lich = d => { const k = d.getFullYear() + '-' + d.getMonth(); if (!(k in lichThang)) { const sh = tabLich_(ss, d); lichThang[k] = sh ? docLich_(sh) : []; } return lichThang[k]; };
  [[homNay, 0], [homQua, 1440]].forEach(([d, lech]) => {             // ca đêm hôm qua kéo sang sáng nay
    const t = phut + lech;
    lich(d).forEach(p => {
      const code = p.ca[d.getDate()], m = code && code.match(/^C([1-4])/); if (!m) return;
      const g = CA_GIO['C' + m[1]], trong = t >= g[0] && t < g[1], gan = t >= g[0] - LT_BIEN && t < g[1] + LT_BIEN;
      if (gan) kq.push({ ten: p.ten, phan: p.phan, ca: code, uuTien: trong ? 0 : 1, trucDoi: /TRỰC ĐỘI/i.test(p.phan) });
    });
  });
  kq.sort((x, y) => x.uuTien - y.uuTien || x.phan.localeCompare(y.phan) || x.ca.localeCompare(y.ca) || x.ten.localeCompare(y.ten, 'vi'));
  const seen = {}, out = kq.filter(p => seen[p.ten] ? false : (seen[p.ten] = 1));
  cache.put(key, JSON.stringify(out), 600);
  return out;
}
function dangTrucAnToan_() { try { return dangTruc_(); } catch (e) { console.error('Lịch trực: ' + e); return []; } }
/** Kiểm tra: in danh sách đang trực lúc này */
function thuLichTruc() { dangTruc_().forEach(p => console.log((p.uuTien ? '(giao ca) ' : '') + p.phan + ' · ' + p.ca + ' · ' + p.ten)); }

/* ======================= DANH SÁCH NGƯỜI YÊU CẦU (hãng HK, PVMĐ, thợ máy) – TỰ GHI ======================= */
const SHEET_NYC = 'DS_NGUOI_YEU_CAU';
const NYC_H = ['Số thẻ', 'Họ tên', 'Đơn vị (trên thẻ)', 'Vai trò', 'Điện thoại', 'Hạn thẻ', 'Lần đầu gửi', 'Lần gần nhất',
  'Số phiếu', 'Hoàn thành', 'Hủy', 'Không thực hiện', 'Báo ảo', 'Báo ảo 30 ngày', 'Ảnh thẻ gần nhất', 'Ghi chú (Đội CA)'];
function sheetNYC_() {
  const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
  let sh = ss.getSheetByName(SHEET_NYC);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NYC); sh.getRange(1, 1, 1, NYC_H.length).setValues([NYC_H]).setFontWeight('bold').setBackground('#0b3a6e').setFontColor('#fff');
    sh.setFrozenRows(1); sh.getRange(2, 7, 5000, 2).setNumberFormat('dd/MM/yyyy HH:mm');
  }
  return sh;
}
/** Gọi khi có phiếu mới: thêm người mới hoặc cập nhật thông tin + số phiếu của người đã có */
function upsertNYC_(o) {
  const k = normThe_(o['Số thẻ']); if (!k) return;
  const sh = sheetNYC_(), n = sh.getLastRow();
  const keys = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(x => normThe_(x[0])) : [];
  const i = keys.indexOf(k), now = o['Thời gian gửi'] || new Date();
  const info = [o['Họ tên người yêu cầu'], o['Đơn vị (trên thẻ)'], o['Vai trò'], o['Điện thoại'], o['Hạn thẻ']];
  if (i < 0) sh.appendRow([o['Số thẻ']].concat(info, [now, now, 1, 0, 0, 0, 0, 0, o['Ảnh thẻ (link)'] || '', '']));
  else {
    const r = i + 2, cnt = +sh.getRange(r, 9).getValue() || 0;
    sh.getRange(r, 2, 1, 5).setValues([info]); sh.getRange(r, 8, 1, 2).setValues([[now, cnt + 1]]);
    if (o['Ảnh thẻ (link)']) sh.getRange(r, 15).setValue(o['Ảnh thẻ (link)']);
  }
}
/** Đồng bộ đầy đủ số liệu từng người từ sheet phiếu (chạy mỗi giờ cùng đối khớp ERP); giữ cột Ghi chú do Đội CA ghi */
function dongBoNguoiYeuCau() {
  const v = getSheet_().getLastRow() > 1 ? getSheet_().getRange(2, 1, getSheet_().getLastRow() - 1, HEADERS.length).getValues() : [];
  const sh = sheetNYC_(), n = sh.getLastRow(), note = {};
  if (n > 1) sh.getRange(2, 1, n - 1, NYC_H.length).getValues().forEach(x => note[normThe_(x[0])] = x[15]);
  const m = {}, d30 = new Date(Date.now() - 30 * 864e5);
  v.forEach(r => {
    const k = normThe_(r[C['Số thẻ']]); if (!k || !r[0]) return;
    const t = r[1] instanceof Date ? r[1] : null, st = r[C['Trạng thái']];
    const p = m[k] || (m[k] = { the: r[C['Số thẻ']], dau: t, cuoi: t, so: 0, ht: 0, huy: 0, kth: 0, ao: 0, ao30: 0 });
    if (t && (!p.cuoi || t >= p.cuoi)) Object.assign(p, { cuoi: t, ten: r[C['Họ tên người yêu cầu']], dv: r[C['Đơn vị (trên thẻ)']], vt: r[C['Vai trò']],
      sdt: r[C['Điện thoại']], han: r[C['Hạn thẻ']], anh: r[C['Ảnh thẻ (link)']] || p.anh });
    if (t && (!p.dau || t < p.dau)) p.dau = t;
    const thayThe = st === 'Hủy' && /^Sửa – thay thế/.test(String(r[C['Lý do (hủy/sửa/không TH)']]));
    if (!thayThe) p.so++;                                                   // phiếu cũ bị thay khi sửa không tính thêm
    if (st === 'Hoàn thành') p.ht++; else if (st === 'Hủy' && !thayThe) p.huy++; else if (st === 'Không thực hiện') p.kth++;
    else if (st === 'Báo ảo') { p.ao++; if (t && t >= d30) p.ao30++; }
  });
  const out = Object.keys(m).map(k => m[k]).sort((a, b) => (b.cuoi || 0) - (a.cuoi || 0))
    .map(p => [p.the, p.ten || '', p.dv || '', p.vt || '', p.sdt || '', p.han || '', p.dau || '', p.cuoi || '', p.so, p.ht, p.huy, p.kth, p.ao, p.ao30, p.anh || '', note[normThe_(p.the)] || '']);
  if (n > 1) sh.getRange(2, 1, n - 1, NYC_H.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, NYC_H.length).setValues(out);
  return out.length;
}

/* ======================= 1. ĐỌC THẺ HAN ======================= */
function scanCard_(dataUrl) {
  if (!dataUrl) return { ok: false, error: 'Không có ảnh' };
  const blob = Utilities.newBlob(Utilities.base64Decode(dataUrl.split(',')[1]), 'image/jpeg', 'scan.jpg');
  // Ảnh → Google Docs có OCR tiếng Việt → lấy chữ → xóa file tạm
  const f = Drive.Files.create({ name: 'tmp_ocr_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, blob, { ocrLanguage: 'vi' });
  let text = '';
  try { text = DocumentApp.openById(f.id).getBody().getText(); }
  finally { Drive.Files.remove(f.id); }
  const p = parseHanCard_(text);
  p.ok = true; p.raw = text.slice(0, 1500);
  return p;
}

/** Bóc tách thẻ KSAN Cảng HKQT Nội Bài: "HAN. 06xxx", hạn dd/mm/yyyy, HỌ TÊN (in hoa), chức danh, đơn vị (dòng cuối) */
function parseHanCard_(text) {
  const lines = text.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 1);
  const out = { soThe: '', hoTen: '', donVi: '', hanThe: '' };

  const m = text.match(/HAN\s*[\.,:]?\s*([0-9OoIlSB]{3,7})/);
  if (m) out.soThe = 'HAN.' + m[1].replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');

  const dt = text.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(20\d{2})/);
  if (dt) out.hanThe = ('0' + dt[1]).slice(-2) + '/' + ('0' + dt[2]).slice(-2) + '/' + dt[3];

  const HEAD = /(CẢNG|HÀNG KHÔNG|QUỐC TẾ|NỘI BÀI|AIRPORT|INTERNATIONAL|NOI BAI|SECUR|^HAN\b)/i;
  const UNIT = /^(T\.?\s?T\b|TRUNG TÂM|TT\b|CÔNG TY|CTY|CHI NHÁNH|CN\b|ĐOÀN|PHÒNG|BAN\b|ĐỘI|XÍ NGHIỆP|HÃNG|VĂN PHÒNG|CẢNG VỤ)/i;
  const isUpperName = s => /^[A-ZÀ-Ỹ][A-ZÀ-Ỹ ]+$/.test(s) && s.split(' ').length >= 2 && s.split(' ').length <= 6 && !HEAD.test(s) && !UNIT.test(s);

  // Đơn vị: dòng khớp mẫu đơn vị, ưu tiên dòng cuối cùng
  for (let i = lines.length - 1; i >= 0; i--) if (UNIT.test(lines[i])) { out.donVi = lines[i]; break; }
  // Họ tên: dòng in hoa ≥2 chữ, nằm sau số HAN; ưu tiên dòng bắt đầu bằng họ phổ biến
  const HO = /^(NGUYỄN|TRẦN|LÊ|PHẠM|HOÀNG|HUỲNH|PHAN|VŨ|VÕ|ĐẶNG|BÙI|ĐỖ|HỒ|NGÔ|DƯƠNG|LÝ|ĐINH|ĐÀO|TRỊNH|MAI|LƯƠNG|TẠ|CAO|LƯU|TÔ|ĐOÀN|LA|VƯƠNG|KIỀU|QUÁCH|TRƯƠNG|LÂM|PHÙNG|NGHIÊM|HÀ|KHUẤT|TIÊU|THÂN|LẠI|CHU|TĂNG|NÔNG)\b/;
  const cands = lines.filter(isUpperName);
  out.hoTen = cands.find(s => HO.test(s)) || cands[cands.length - 1] || '';
  out.hoTen = titleCase_(out.hoTen);
  return out;
}
function titleCase_(s) { return s.toLowerCase().replace(/(^|\s)(\S)/g, (a, b, c) => b + c.toUpperCase()); }

/* ======================= 2. GHI ORDER ======================= */
function submit_(d) {                                                   // v29: bọc – tự tiếp nhận theo lịch trực sau khi nhả khóa
  const res = submitCore_(d);
  try { xuLyTuTN_(); } catch (e) { console.error('Tự tiếp nhận: ' + e); }
  return res;
}
function submitCore_(d) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = getSheet_();
    const dup = findRow_(sh, r => cids_(r[C['Client ID']]).indexOf(d.clientId) >= 0);
    if (dup) return { ok: true, orderId: dup.row[0], duplicate: true };

    // SỬA ORDER = gửi order mới thay thế order cũ (giữ nguyên người order + ảnh thẻ của order cũ)
    let old = null;
    if (d.thayThe) {
      old = findRow_(sh, r => r[0] === d.thayThe);
      if (!old) return { ok: false, error: 'Không tìm thấy phiếu ' + d.thayThe };
      const cungMay = d.thayTheClientId && old.row[C['Client ID']] === d.thayTheClientId;
      if (!cungMay && !((d.anhThe || nhapTay_(d)) && d.soThe && d.hoTen)) return { ok: false, error: 'Sửa phiếu theo số hiệu chuyến bay: cần quét thẻ HAN hoặc nhập tay số thẻ, họ tên của người sửa' };
      if (!cungMay) d.nguoiKhac = String(old.row[C['Số thẻ']]).toUpperCase() !== String(d.soThe).toUpperCase();
      const st = old.row[C['Trạng thái']];
      if (['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(st) < 0) return { ok: false, error: 'Order ' + d.thayThe + ' đang "' + st + '" – không sửa được, liên hệ NV cầu' };
      if (!d.anhThe && !(nhapTay_(d) && !cungMay)) {
        ['Số thẻ:soThe', 'Họ tên người yêu cầu:hoTen', 'Đơn vị (trên thẻ):donVi', 'Hạn thẻ:hanThe', 'Nguồn tên/số thẻ:nguon', 'Vai trò:vaiTro']
          .forEach(x => { const [h, k] = x.split(':'); d[k] = String(old.row[C[h]]); });
        d.sdt = String(old.row[C['Điện thoại']] || '');
        d._photo = old.row[C['Ảnh thẻ (link)']];
      }
    }
    const err = validate_(d); if (err) return { ok: false, error: err };
    const ban = hanChe_(d.soThe);
    if (ban) return { ok: false, error: 'Thẻ ' + d.soThe + ' đang tạm dừng gửi phiếu (' + ban + '). Liên hệ Đội vận hành Cầu hành khách.' };
    // Chống trùng: cùng chuyến với phiếu đang hiệu lực. Trùng dịch vụ → không tạo phiếu, nhắc Trực Đội phiếu cũ; khác dịch vụ → vẫn tạo, kèm cảnh báo
    const day = fmtD_(parseD_(d.ngay)), daCo = [];
    findRow_(sh, r => { if (r[0] !== d.thayThe && ACTIVE.indexOf(r[C['Trạng thái']]) >= 0 && cungChuyen_(r, d)) daCo.push(r); return false; });
    const trung = daCo.find(r => SVC_LIST.some(([k, t]) => d[k] && r[C[t + ' - loại']]));
    if (trung) {
      try { baoTrung_(trung, d); } catch (e) { console.error('Báo trùng phiếu: ' + e); }
      return { ok: false, error: 'PHIẾU ĐÃ YÊU CẦU: chuyến ' + d.cb + ' ngày ' + fmtD_(trung[C['Ngày phục vụ']]) + ' đã có phiếu ' + trung[0] + ' gửi lúc ' + gioGui_(trung) + ' (' + trung[C['Trạng thái']] +
        ') cho dịch vụ này. Muốn thay đổi: vào "Phiếu của tôi" → Sửa; nếu phiếu do người khác gửi, tìm theo số hiệu chuyến bay rồi Sửa (quét thẻ).' };
    }

    // v12: quét ACDM – đúng chuyến, đúng vị trí cầu, trong vòng 4 giờ trước TOBT; không khớp → app đề nghị người gửi kiểm tra lại
    // Gửi sớm vẫn ghi nhận: tin BOT nhắc bàn giao ca phục vụ. (app cũ không có hoiSom thì không hỏi, chỉ cảnh báo trong tin; sửa phiếu mà giữ nguyên chuyến + vị trí thì không hỏi)
    let canh = null;
    if (!(old && normCb_(old.row[C['CB đi']] || old.row[C['CB đến']]) === normCb_(d.cb) && +old.row[C['Cầu']] === +d.cau)) {
      try { canh = quetChuyen_(d); if (canh) canh = quetChuyen_(d, true); }                   // thấy sai → đọc lại ACDM mới nhất rồi mới hỏi
      catch (e) { console.error('Quét chuyến bay: ' + e); canh = null; }                       // lỗi đọc ACDM → không chặn phiếu
      if (canh && canh.chan) return { ok: false, error: canh.chan };                                // v28h: chuyến đã rời bến > 30 phút → không cho gửi
      if (canh && d.hoiSom && !d.xacNhanSom) return { ok: false, canXacNhan: true, error: canh.hoi, hoiEn: canh.hoiEn };
    }

    const now = new Date();
    const id = newOrderId_(sh, now);
    const photo = d._photo || (d.anhThe ? savePhoto_(d.anhThe, id, d.hoTen) : 'Không ảnh – nhập tay');
    const di = d.loaiChuyen !== 'Đến', xn = d.xacNhanSom ? ' (người gửi đã xác nhận vẫn gửi)' : '';
    const o = {
      'Mã phiếu YC': id, 'Thời gian gửi': now, 'Số thẻ': d.soThe, 'Họ tên người yêu cầu': d.hoTen, 'Đơn vị (trên thẻ)': d.donVi,
      'Hạn thẻ': d.hanThe, 'Nguồn tên/số thẻ': d.nguon || 'Tự đọc', 'Vai trò': d.vaiTro, 'Điện thoại': d.sdt ? "'" + d.sdt : '',
      'Ngày phục vụ': parseD_(d.ngay), 'Cầu': +d.cau, 'Hãng': (d.hang || d.cb.slice(0, 2)).toUpperCase(),
      'CB đến': di ? '' : d.cb, 'Chặng đến': di ? '' : d.route, 'CB đi': di ? d.cb : '', 'Chặng đi': di ? d.route : '',
      'Ghi chú': d.ghiChu, 'Ảnh thẻ (link)': photo, 'Trạng thái': 'Chờ tiếp nhận', 'Client ID': d.clientId,
      'Chữ OCR': d.ocrText || '', 'Thiết bị': d.thietBi || '',
      'Loại chuyến': di ? 'Đi' : 'Đến', 'Route': d.route, 'Số ĐK tàu bay': d.soDK || '', 'Loại tàu bay': d.loaiTB || '',
      'Nguồn chuyến bay': d.nguonCB || 'Nhập tay', 'Thay thế cho': d.thayThe || '',
      'Lịch sử': stamp_() + ' Tạo' + (d.thayThe ? ' (sửa ' + d.thayThe + (d.nguoiKhac ? ', người sửa khác người yêu cầu ban đầu ' + old.row[C['Số thẻ']] : '') + ')' : '') + ' – ' + d.soThe + ' ' + d.hoTen +
        (canh && canh.ghi ? ' · KIỂM TRA LẠI: ' + canh.ghi + xn : '') + (canh && canh.som ? '\n' + stamp_() + ' PHIẾU BÁO SỚM – TOBT ' + canh.som.tobt + ', ' + nhacCa_(canh.som.t, d) : '') +
        (daCo.length ? '\n' + stamp_() + ' PHIẾU ĐÃ YÊU CẦU trước đó: ' + daCo.map(tomTat_).join('; ') : '')
    };
    [['dien', 'Điện'], ['nuoc', 'Nước'], ['khi', 'Khí']].forEach(([k, t]) => {
      if (!d[k]) return;
      o[t + ' - loại'] = d[k].loai; o[t + ' - từ'] = dt_(d[k].tu); o[t + ' - đến'] = dt_(d[k].den);
      o[t + ' - phút'] = minutes_(d[k].tu, d[k].den);
      if (k !== 'nuoc' && d[k].tb) o[t + ' - thiết bị'] = String(d[k].tb);
    });
    if (d.nuoc) { o['Nước - lượng'] = +d.nuoc.luong; o['Nước - ĐV lượng'] = d.nuoc.dvLuong; }
    if (d.khi) { try { const nd = nhietDo_(dt_(d.khi.tu), dt_(d.khi.den));                       // v33: PCA khi trời lạnh < ngưỡng → chỉ chạy quạt gió
      if (nd && nd.t < pcaNguong_()) o['Lịch sử'] += '\n' + stamp_() + ' 🌡️ ' + nd.t + '°C (' + nd.nguon + ', dưới ' + pcaNguong_() + '°C) – PCA KHÔNG chạy máy nén, chỉ chạy QUẠT GIÓ' +
        (d.xnLanh ? ' · người gửi đã xác nhận vẫn yêu cầu' : ''); } catch (e) { console.error('Nhiệt độ PCA: ' + e); } }
    try { o['Turnaround'] = timTurnaround_(di ? 'Đi' : 'Đến', d.cb, d.soDK, d.cau, parseD_(d.ngay)); } catch (e) { console.error('Turnaround: ' + e); }   // v26
    if (!old && o['Turnaround']) { const g = gopTA_(sh, o, d); if (g) { try { upsertNYC_(o); } catch (e) { } return g; } }   // v26a: cùng tàu, cùng vị trí, cùng thời điểm → GỘP 1 phiếu
    const row = HEADERS.map(h => o[h] === undefined ? '' : o[h]);
    sh.appendRow(row);
    const r = sh.getLastRow();
    try { upsertNYC_(o); } catch (e) { console.error('DS người yêu cầu: ' + e); }
    if (old) {                                                  // order cũ → Hủy (thay thế)
      sh.getRange(old.r, C['Trạng thái'] + 1).setValue('Hủy');
      sh.getRange(old.r, C['Lý do (hủy/sửa/không TH)'] + 1).setValue('Sửa – thay thế bởi ' + id + (d.lyDo ? ': ' + d.lyDo : ''));
      log_(sh, old.r, 'Hủy do sửa → ' + id + ' – ' + d.soThe + ' ' + d.hoTen);
    }
    // v22: phiếu gửi sớm → XẾP HÀNG ĐỢI, đến giờ hẹn (TOBT − HANG_DOI_GIO giờ) BOT mới báo Đội Cầu; phiếu sửa thì báo ngay
    let hen = 0;
    if (!old) { try { hen = henBao_(row, ctxKT_([])); } catch (e) { console.error('Hẹn báo: ' + e); hen = 0; } }
    if (hen > now.getTime() + 5 * 60e3) {
      const hd = docHD_(); hd[id] = { hen: hen, tb: 0 }; ghiHD_(hd);
      const gh = Utilities.formatDate(new Date(hen), TZ, 'HH:mm dd/MM');
      sh.getRange(r, C['Zalo'] + 1).setValue('HẸN ' + gh);
      log_(sh, r, 'XẾP HÀNG ĐỢI – BOT báo Đội Cầu lúc ' + gh + (canh && canh.ghi ? ' · KIỂM TRA LẠI: ' + canh.ghi : ''));
      return { ok: true, orderId: id, henBao: gh, henPhut: Math.round(hangDoiGio_() * 60) };
    }
    if (!(canh && canh.ghi) && !daCo.length) datTuTN_(row);                   // v29: không có cảnh báo, không trùng → tự tiếp nhận theo lịch trực
    sh.getRange(r, C['Zalo'] + 1).setValue(sendNoiBo_(msgOrder_(row, old ? old.row : null, d.lyDo, d.nguoiKhac,
      canh || daCo.length ? m => {
        const RB = ['b', DO];
        daCo.forEach(r => m.line().add('🔁 PHIẾU ĐÃ YÊU CẦU: ' + tomTat_(r) + '. Lưu ý khi phục vụ, tránh trùng phiếu.', RB));
        if (canh && canh.som) m.line().add('📌 PHIẾU BÁO SỚM – TOBT ' + canh.som.tobt + ' (còn ' + canh.som.con + '): ' + nhacCa_(canh.som.t, d), RB);
        if (canh && canh.ghi) m.line().add('⚠️ KIỂM TRA LẠI: ' + canh.ghi + xn, RB);
        m.line();
      } : null)) ? 'OK' : 'LỖI');
    if (old) notifyHang_('✏️ ' + d.cb + ' · vị trí ' + pad2_(d.cau) + ': phiếu yêu cầu ' + old.row[0] + ' đã được SỬA thành ' + id, id);
    return { ok: true, orderId: id };
  } finally { lock.releaseLock(); }
}

const GIAO_CA = [7 * 60 + 30, 19 * 60 + 30];   // v23g: mốc giao ca Đội cầu (2 ca / 3 kíp): 07:30 và 19:30
/** Mốc giao ca gần nhất tính tới thời điểm t (ms) */
function dauCa_(t) {
  const n = new Date(t), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), p = (t - d0) / 60e3;
  const m = GIAO_CA.filter(x => x <= p).pop();
  return m === undefined ? new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime() + GIAO_CA[1] * 60e3 : d0 + m * 60e3;
}
/** Câu nhắc ca phục vụ cho phiếu báo sớm. Giờ phục vụ = giờ mở cấp trên phiếu, không có thì TOBT − 60 phút */
function nhacCa_(tobt, d) {
  const tu = ['dien', 'khi'].map(k => d[k] && gioMs_(d[k].tu, parseD_(d.ngay))).filter(Boolean), pv = tu.length ? Math.min.apply(null, tu) : tobt - 3600e3;
  const ca = dauCa_(pv);
  return ca > Date.now() ? 'Trực Đội BÀN GIAO CA SAU (ca từ ' + Utilities.formatDate(new Date(ca), TZ, 'HH:mm dd/MM') + ') lưu ý để phục vụ' : 'phục vụ trong ca này, Trực Đội lưu ý theo dõi';
}

/** Phiếu r và phiếu đang gửi d có cùng chuyến không: cùng số hiệu + cùng ngày; hoặc lệch 1 ngày nhưng giờ phục vụ chồng nhau (chuyến sau 0h) */
function cungChuyen_(r, d) {
  if ([r[C['CB đi']], r[C['CB đến']]].filter(String).map(normCb_).indexOf(normCb_(d.cb)) < 0) return false;   // v26a: phiếu gộp Turnaround có cả số hiệu đến và đi
  const nr = parseD_(fmtD_(r[C['Ngày phục vụ']])), nd = parseD_(d.ngay);
  if (fmtD_(nr) === fmtD_(nd)) return true;
  if (!(Math.abs(nr - nd) <= 86400e3)) return false;
  const g = khungGio_(r, nr), tu = [], den = [];
  ['dien', 'khi'].forEach(k => { if (d[k]) { tu.push(gioMs_(d[k].tu, nd)); den.push(gioMs_(d[k].den, nd)); } });
  return !!g && tu.length > 0 && Math.min.apply(null, tu) < g.den && Math.max.apply(null, den) > g.tu;
}
const gioGui_ = r => r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'HH:mm dd/MM') : String(r[1] || '');
/** "CA261224-004 gửi 06:57 24/12, vị trí 18, Nước (Đã tiếp nhận – Đặng Hào Quang)" */
function tomTat_(r) {
  return r[0] + ' gửi ' + gioGui_(r) + ', vị trí ' + pad2_(r[C['Cầu']]) + ', ' + SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).map(x => x[1]).join(' + ') +
    ' (' + r[C['Trạng thái']] + (r[C['NV được phân công']] ? ' – ' + r[C['NV được phân công']] : '') + ')';
}
/** Có người gửi lại phiếu cùng chuyến, cùng dịch vụ → nhắc CA2A về phiếu cũ (mỗi phiếu cũ tối đa 1 tin / 30 phút) */
function baoTrung_(r, d) {
  const cache = CacheService.getScriptCache(), key = 'trung_' + r[0];
  if (cache.get(key)) return;
  const m = new ZMsg_(), B = ['b'];
  m.add('🔁 PHIẾU ĐÃ YÊU CẦU · ' + normCb_(d.cb) + ' · ' + fmtD_(r[C['Ngày phục vụ']]), ['b', DO]);
  m.line().add('Phiếu đã có: ' + tomTat_(r), B);
  m.line().add('Vừa có người gửi lại cùng chuyến, cùng dịch vụ: ' + d.soThe + ' - ' + d.hoTen + '. Hệ thống KHÔNG tạo phiếu mới để tránh trùng.');
  m.line().add(r[C['Trạng thái']] === 'Hoàn thành' ? '👉 Phiếu cũ đã hoàn thành – Trực Đội kiểm tra hãng có cần cấp thêm không.' : '👉 Lưu ý khi phục vụ theo phiếu ' + r[0] + '.', B);
  sendNoiBo_(m);
  cache.put(key, '1', 1800);
}

const GUI_SOM_GIO = 4;   // giờ: phiếu gửi sớm hơn TOBT quá mức này thì app hỏi lại
/**
 * Quét ACDM khi có phiếu: số hiệu có đúng ở vị trí cầu đã chọn và trong vòng GUI_SOM_GIO trước TOBT không.
 * Trả null nếu khớp (hoặc ACDM không có dữ liệu ngày đó); không khớp → { ghi (sai chuyến/vị trí), som (gửi sớm), hoi, hoiEn }.
 * Chuyến ĐẾN chỉ kiểm tra số hiệu + vị trí (ACDM_PBB không có giờ dự kiến đến).
 */
function quetChuyen_(d, docMoi) {
  const di = d.loaiChuyen !== 'Đến', ngay = parseD_(d.ngay), cb = normCb_(d.cb), now = Date.now(), cau = +d.cau, H = 3600e3;
  const ds = {};
  [-1, 0, 1].forEach(k => {
    const x = new Date(ngay.getFullYear(), ngay.getMonth(), ngay.getDate() + k);
    ds[k] = allFlights_(x, docMoi).all.map(o => ({ o: o, d: x.getTime(), t: o.gioFull ? gioMs_(o.gioFull, x) : null }));
  });
  if (!ds[0].length) return null;                                                              // chưa có lịch bay ngày này → không đủ căn cứ
  const cua = k => ds[k].filter(x => x.o.loai === (di ? 'Đi' : 'Đến') && normCb_(x.o.cb) === cb), dungVt = x => standNo_(x.o.cau) === cau;
  const chon = l => l.find(dungVt) || l[0];
  const f = di ? chon(cua(0).filter(x => !x.o.xong)) ||
                 chon(cua(-1).filter(x => !x.o.xong && x.t !== null && x.t >= ngay.getTime())) ||       // chuyến hôm trước lùi sang sau 0h
                 chon(cua(1).filter(x => !x.o.xong && x.t !== null && x.t < x.d + 6 * H)) ||            // chuyến 0h–6h nhưng chọn ngày hôm trước
                 chon(cua(0))
               : chon(cua(0)) || cua(-1).concat(cua(1)).find(dungVt);
  const hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm'), dm = t => Utilities.formatDate(new Date(t), TZ, 'dd/MM'), vt = pad2_(cau);
  const loi = [], en = [], ghi = []; let som = null;
  if (!f) {
    loi.push('ACDM không có chuyến ' + cb + ' tại nhà ga T2 ngày ' + dm(ngay) + '.'); en.push('A-CDM has no flight ' + cb + ' at Terminal 2 on ' + dm(ngay) + '.');
    ghi.push('ACDM không có chuyến ' + cb + ' tại T2 ngày ' + dm(ngay));
  } else {
    if (di && f.o.xong) {
      const x = gioMs_(f.o.xong, new Date(f.d));
      loi.push('Chuyến ' + cb + ' đã rời bến lúc ' + hm(x) + ' ngày ' + dm(x) + '.'); en.push('Flight ' + cb + ' already departed at ' + hm(x) + ' on ' + dm(x) + '.');
      ghi.push('chuyến ' + cb + ' đã rời bến ' + hm(x) + ' ' + dm(x));
      if (x < now - 30 * 60e3) var chan = 'Chuyến ' + cb + ' đã rời bến lúc ' + hm(x) + ' ngày ' + dm(x) + ' (ACDM) – không lập phiếu cho chuyến đã đi. Kiểm tra lại NGÀY BAY / số hiệu (Flight already departed).';
    }
    if (standNo_(f.o.cau) >= 0 && !dungVt(f)) {
      loi.push('ACDM ghi chuyến ' + cb + ' ở vị trí ' + f.o.cau + ', phiếu chọn vị trí ' + vt + '.'); en.push('A-CDM shows flight ' + cb + ' at stand ' + f.o.cau + ', but stand ' + vt + ' was selected.');
      ghi.push('ACDM ghi ' + cb + ' ở vị trí ' + f.o.cau + ', phiếu chọn ' + vt);
    }
    if (di && !f.o.xong && f.t !== null && f.t - now > hangDoiGio_() * H) {                  // v23: gửi sớm hơn TOBT quá 120 phút → cảnh báo người gửi
      const p = Math.round((f.t - now) / 60e3), con = Math.floor(p / 60) + ' giờ' + (p % 60 ? ' ' + (p % 60) + ' phút' : '');
      som = { con: con, t: f.t, tobt: hm(f.t) + ' ' + dm(f.t), bao: hm(f.t - hangDoiGio_() * H) + ' ' + dm(f.t - hangDoiGio_() * H), p: p };
    }
  }
  if (typeof chan !== 'undefined' && chan) return { chan: chan, ghi: ghi.join('; ') };
  if (!loi.length && !som) return null;
  if (!loi.length) {                                                                            // chỉ gửi sớm → cảnh báo, phiếu xếp hàng đợi
    const ph = Math.round(hangDoiGio_() * 60);
    return { ghi: '', som: som,
      hoi: '⏰ PHIẾU GỬI SỚM: chuyến ' + cb + ' bay lúc ' + som.tobt + ' (còn ' + som.con + ').\n\nPhiếu sẽ được ghi nhận và XẾP HÀNG ĐỢI; Đội Cầu hành khách nhận phiếu lúc ' + som.bao +
        ' (' + ph + ' phút trước TOBT).\n\nBấm OK để gửi, bấm Hủy để sửa lại.',
      hoiEn: '⏰ EARLY REQUEST: flight ' + cb + ' departs at ' + som.tobt + ' (' + Math.floor(som.p / 60) + 'h' + pad2_(som.p % 60) + ' from now).\n\nThe request will be recorded and QUEUED; the boarding bridge team will receive it at ' +
        som.bao + ' (' + ph + ' minutes before TOBT).\n\nTap OK to send, or Cancel to edit.' };
  }
  if (som) { loi.push('⏰ Gửi sớm: chuyến bay lúc ' + som.tobt + ' (còn ' + som.con + ') – phiếu sẽ xếp hàng đợi tới ' + som.bao + '.'); en.push('⏰ Early: departs at ' + som.tobt + ' – the request will be queued until ' + som.bao + '.'); }
  // gợi ý: chuyến đi cùng hãng tại vị trí đã chọn, bay trong vòng 4 giờ tới
  const gan = di ? ds[0].concat(ds[1]).filter(x => x.o.loai === 'Đi' && !x.o.xong && x.t !== null && x.t > now && x.t - now <= GUI_SOM_GIO * H && dungVt(x) &&
    normCb_(x.o.cb) !== cb && x.o.cb.slice(0, 2) === cb.slice(0, 2)).sort((a, b) => a.t - b.t)[0] : null;
  if (gan) { loi.push('Tại vị trí ' + vt + ' có chuyến ' + gan.o.cb + ' bay lúc ' + hm(gan.t) + ' ngày ' + dm(gan.t) + '.'); en.push('At stand ' + vt + ', flight ' + gan.o.cb + ' departs at ' + hm(gan.t) + ' on ' + dm(gan.t) + '.'); }
  return { ghi: ghi.join('; '), som: som,
    hoi: loi.join('\n') + '\n\nĐề nghị kiểm tra lại thông tin chuyến bay.\nBấm Hủy để sửa lại, bấm OK nếu chắc chắn đúng và vẫn gửi.',
    hoiEn: en.join('\n') + '\n\nPlease check the flight details.\nTap Cancel to correct, or OK to send anyway.' };
}

/** v28h – CHẶN KHI LẬP PHIẾU: ngày phục vụ đã qua / quá xa, giờ đóng cấp đã qua (phiếu "báo bù" dịch vụ cũ không được lập qua app) */
const CHAN_QUA_PHUT = 60;
function chanNgay_(d) {
  const nd = parseD_(d.ngay); if (!(nd instanceof Date) || isNaN(nd)) return 'Ngày phục vụ không hợp lệ';
  const now = Date.now(), h = new Date(), homNay = new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime(), dm = t => Utilities.formatDate(new Date(t), TZ, 'dd/MM/yyyy');
  if (nd.getTime() > homNay + 86400e3) return 'Ngày phục vụ ' + dm(nd) + ' quá xa – chỉ lập phiếu cho hôm nay hoặc ngày mai (Requests only for today or tomorrow).';
  if (nd.getTime() < homNay - 86400e3) return 'Ngày phục vụ ' + dm(nd) + ' đã qua – không lập phiếu cho ngày cũ. Kiểm tra lại NGÀY BAY (Service date is in the past).';
  let denMax = null;
  for (const k of ['dien', 'khi']) {
    if (!d[k] || !d[k].den) continue;
    const t = gioMs_(d[k].den, nd); if (t === null || isNaN(t)) continue;
    denMax = Math.max(denMax || 0, t);
    if (t < now - CHAN_QUA_PHUT * 60e3) return 'Giờ đóng cấp ' + TEN_TB[k] + ' ' + Utilities.formatDate(new Date(t), TZ, 'HH:mm dd/MM') + ' đã qua – không lập phiếu cho dịch vụ đã kết thúc. Kiểm tra lại NGÀY và GIỜ cấp (Service end time is in the past).';
  }
  if (nd.getTime() < homNay && denMax === null) return 'Ngày phục vụ ' + dm(nd) + ' là hôm qua – chỉ chấp nhận khi có giờ cấp chưa kết thúc. Kiểm tra lại NGÀY BAY.';
  return '';
}
const nhapTay_ = d => d && d.nguon === 'Nhập tay (không ảnh)' && !d.anhThe;
function validate_(d) {
  const tay = nhapTay_(d);
  if (!d._photo && !tay && (!d.anhThe || d.anhThe.indexOf('data:image') !== 0)) return 'Bắt buộc có ảnh thẻ HAN hoặc nhập tay số thẻ, họ tên người yêu cầu';
  if (!String(d.soThe || '').trim() || !String(d.hoTen || '').trim()) return 'Bắt buộc nhập số thẻ và họ tên người yêu cầu';
  if (tay && !/\d{4,}/.test(d.soThe)) return 'Số thẻ nhập tay chưa đúng (cần có ít nhất 4 chữ số)';
  if (tay && !/\S+\s+\S+/.test(String(d.hoTen).trim())) return 'Nhập đầy đủ họ và tên người yêu cầu';
  if (!d.ngay || !d.cau) return 'Thiếu ngày hoặc cầu';
  const cn = chanNgay_(d); if (cn) return cn;                                                   // v28h: chặn phiếu sai ngày / dịch vụ đã qua
  if (CAU_T2.indexOf(+d.cau) < 0) return 'Vị trí ' + d.cau + ' không có cầu hành khách T2';
  if (+d.cau === VT_12B && ((d.dien && d.dien.loai) || (d.khi && d.khi.loai))) return 'Vị trí 12B không có cầu hành khách – chỉ cấp NƯỚC (PWS). Điện GPU, khí PCA hãng gọi xe của PVMĐ (Stand 12B: potable water only).';
  if (!d.cb) return 'Chưa chọn chuyến bay';
  if (!d.dien && !d.nuoc && !d.khi) return 'Chưa chọn dịch vụ';
  for (const k of ['dien', 'khi']) if (d[k]) {                     // nước không cần thời gian
    if (!d[k].tu || !d[k].den) return 'Thiếu thời gian mở/đóng cấp';
    if (new Date(d[k].den) <= new Date(d[k].tu)) return 'Giờ đóng cấp phải lớn hơn giờ mở cấp';
  }
  try {
    const st = standStatus_(d.cau);
    for (const k of ['dien', 'khi', 'nuoc']) if (d[k]) {
      if (st[k].lock) return st[k].msg;
      const vt = pad2_(d.cau);
      if (k === 'nuoc') {
        if (st[k].cap && st[k].cap.length && st[k].cap.indexOf(d[k].loai) < 0) return 'Vị trí ' + vt + ' chỉ cấp được ' + st[k].cap.join(', ') + ' cho dịch vụ ' + TEN_TB[k];
        continue;
      }
      // v17: GPU/PCA – công suất = cộng tổng số đầu cấp (cáp/ống) đã chọn
      const units = (TB_DANH_MUC[k][+d.cau] || []), chon = String(d[k].tb || '').split(/\s*,\s*/).filter(String);
      const can = headsOf_(k, d[k].loai);
      if (chon.length) {
        let H = 0; const chuan = [];
        for (const x of chon) {
          const t = tachTB_(x), ma = t.ma;
          const u = units.find(y => y.ma.replace(/\s/g, '') === ma.replace(/\s/g, ''));
          if (!u) return ma + ' không có tại vị trí ' + vt;
          const n = u.ong ? (t.n || Math.min(u.ong, Math.max(1, Math.round((can || 1) / chon.length)))) : 1;
          if (n < 1 || n > soDau_(u)) return ma + ' chỉ có ' + soDau_(u) + ' ' + dauCap_(k);
          if (st[k].down.some(y => y.ma === u.ma)) return ma + ' đang dừng hoạt động – chọn thiết bị khác';
          H += n; chuan.push(tbStr_(k, u, n));
        }
        if (!DAU_CAP_[k][H]) return 'Chỉ chọn 1, 2 hoặc 4 ' + dauCap_(k) + ' ' + TEN_TB[k] + ' (đang chọn ' + H + ')';
        d[k].loai = DAU_CAP_[k][H]; d[k].tb = chuan.join(', ');
      } else {
        if (!can) return 'Loại ' + d[k].loai + ' không hợp lệ cho ' + TEN_TB[k];
        const avail = units.filter(u => st[k].conLai.indexOf(u.ma) >= 0), tong = avail.reduce((a, u) => a + soDau_(u), 0);
        if (d.ver === 'v8' && can < tong && avail.length > 1)
          return 'Chọn ' + dauCap_(k) + ' ' + TEN_TB[k] + ' cần cấp (' + avail.map(u => u.ma).join(' / ') + ')';
        let con = can; const chuan = [];
        avail.forEach(u => { if (con <= 0) return; const n = Math.min(soDau_(u), con); con -= n; chuan.push(tbStr_(k, u, n)); });
        if (con <= 0) d[k].tb = chuan.join(', ');
      }
      if (st[k].cap && st[k].cap.indexOf(d[k].loai) < 0) return 'Vị trí ' + vt + ' chỉ cấp được ' + st[k].cap.join(', ') + ' cho dịch vụ ' + TEN_TB[k];
    }
  } catch (e) { console.error(e); }
  if (d.nuoc) {
    if (!(+d.nuoc.luong > 0)) return 'Thiếu lượng nước cấp';
    if (DV_NUOC.indexOf(d.nuoc.dvLuong) < 0) return 'Đơn vị lượng nước không hợp lệ';
    if (d.nuoc.dvLuong === '%' && +d.nuoc.luong > 100) return 'Lượng nước theo % không quá 100';
  }
  if (d.hanThe && parseD_(d.hanThe) < parseD_(d.ngay)) return 'Thẻ đã hết hạn (' + d.hanThe + ')';
  return '';
}

function savePhoto_(dataUrl, id, name) {
  const blob = Utilities.newBlob(Utilities.base64Decode(dataUrl.split(',')[1]), 'image/jpeg', id + '_' + name + '.jpg');
  const root = DriveApp.getFolderById(P_('FOLDER_ID'));
  const month = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const it = root.getFoldersByName(month);
  return (it.hasNext() ? it.next() : root.createFolder(month)).createFile(blob).getUrl();
}

/* ======================= 3. XEM / SỬA / HỦY / TIẾP NHẬN / HOÀN THÀNH ======================= */
function listOrders_(filter, max, anDanh) {
  const sh = getSheet_(); if (sh.getLastRow() < 2) return { ok: true, items: [] };
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues();
  const sv = (r, t, pre) => r[C[pre + t + ' - loại']] ? Object.assign({ loai: r[C[pre + t + ' - loại']] },
    t === 'Nước' ? { luong: r[C[pre + 'Nước - lượng']], dvLuong: r[C[pre + (pre ? 'Nước - ĐV' : 'Nước - ĐV lượng')]] }
                 : { tu: String(r[C[pre + t + ' - từ']]), den: String(r[C[pre + t + ' - đến']]), phut: r[C[pre + t + ' - phút']], tb: pre ? '' : String(r[C[t + ' - thiết bị']] || '') }) : null;
  const items = v.filter(filter).slice(-max).reverse().map(r => ({
    id: r[0], gui: r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'HH:mm dd/MM') : '', soThe: r[C['Số thẻ']], hoTen: r[C['Họ tên người yêu cầu']],
    ngay: fmtD_(r[C['Ngày phục vụ']]), cau: r[C['Cầu']], cbDen: r[C['CB đến']], changDen: r[C['Chặng đến']],
    cbDi: r[C['CB đi']], changDi: r[C['Chặng đi']], loaiChuyen: r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi'),
    route: r[C['Route']], hang: r[C['Hãng']], soDK: r[C['Số ĐK tàu bay']], loaiTB: r[C['Loại tàu bay']], nguonCB: r[C['Nguồn chuyến bay']],
    dien: sv(r, 'Điện', ''), nuoc: sv(r, 'Nước', ''), khi: sv(r, 'Khí', ''),
    tt: { dien: sv(r, 'Điện', 'TT '), nuoc: sv(r, 'Nước', 'TT '), khi: sv(r, 'Khí', 'TT ') },
    ghiChu: r[C['Ghi chú']], trangThai: r[C['Trạng thái']], nv: r[C['NV tiếp nhận']], clientId: r[C['Client ID']],
    lyDo: r[C['Lý do (hủy/sửa/không TH)']], thayThe: r[C['Thay thế cho']], chenhLech: r[C['Chênh lệch phiếu/thực tế']],
    erp: r[C['ERP đối khớp']], lichSu: r[C['Lịch sử']], pc: r[C['NV được phân công']], doiVT: r[C['ACDM đổi vị trí']] || '', ta: r[C['Turnaround']] || ''
  }));
  if (anDanh) items.forEach(o => { o.clientId = ''; o.lichSu = ''; o.erp = ''; o.pc = ''; });
  return { ok: true, items: items };
}
function normCb_(x) { return String(x || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); }

/** Hủy order tìm theo số hiệu CB – người hủy phải quét thẻ HAN (lưu ảnh thẻ làm bằng chứng) */
function cancelByCard_(d) {
  if (!(d.anhThe || nhapTay_(d)) || !d.soThe || !d.hoTen) return { ok: false, error: 'Hủy phiếu theo số hiệu chuyến bay: cần quét thẻ HAN hoặc nhập tay số thẻ, họ tên của người hủy' };
  const ban = hanChe_(d.soThe); if (ban) return { ok: false, error: 'Thẻ ' + d.soThe + ' đang tạm dừng gửi phiếu (' + ban + ')' };
  const sh = getSheet_(), f = findRow_(sh, r => r[0] === d.orderId);
  if (!f) return { ok: false, error: 'Không tìm thấy phiếu' };
  if (f.row[C['Trạng thái']] === 'Đã tiếp nhận' && !String(d.lyDo || '').trim()) return { ok: false, error: 'Phiếu đã được tiếp nhận – cần ghi lý do hủy' };
  const photo = d.anhThe ? savePhoto_(d.anhThe, d.orderId + '_HUY', d.hoTen) : 'không ảnh – nhập tay';
  const khac = String(f.row[C['Số thẻ']]).toUpperCase() !== String(d.soThe).toUpperCase();
  const r = cancel_(f.row[C['Client ID']], (d.lyDo || '') + ' [người hủy: ' + d.soThe + ' ' + d.hoTen + (khac ? ', KHÁC người yêu cầu' : '') + ' · ảnh thẻ: ' + photo + ']',
    { ten: d.hoTen + ' (' + d.soThe + ')' + (khac ? ' – KHÁC người yêu cầu' : ''), lyDo: d.lyDo || '' });
  return r;
}

/** Người yêu cầu tự hủy: được khi "Chờ tiếp nhận" hoặc "Đã tiếp nhận" (bắt buộc lý do), không được khi đã Hoàn thành */
function cancel_(clientId, lyDo, nguoiHuy) {
  const sh = getSheet_();
  const f = findRow_(sh, r => r[C['Client ID']] === clientId || (clientId && cids_(r[C['Client ID']]).indexOf(String(clientId).split('~')[0]) >= 0));
  if (!f) return { ok: false, error: 'Không tìm thấy phiếu' };
  const st = f.row[C['Trạng thái']];
  if (['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(st) < 0) return { ok: false, error: 'Phiếu đang "' + st + '" – không hủy được, liên hệ NV cầu' };
  if (st === 'Đã tiếp nhận' && !String(lyDo || '').trim()) return { ok: false, error: 'Phiếu đã được tiếp nhận – cần ghi lý do hủy' };
  sh.getRange(f.r, C['Trạng thái'] + 1).setValue('Hủy');
  sh.getRange(f.r, C['Lý do (hủy/sửa/không TH)'] + 1).setValue('Người yêu cầu hủy' + (lyDo ? ': ' + lyDo : ''));
  log_(sh, f.r, 'Người yêu cầu hủy' + (lyDo ? ': ' + lyDo : ''));
  const cb = cbTA_(f.row), m = new ZMsg_(), RB = ['b', DO];
  m.add('❌ HỦY PHIẾU YC ' + f.row[0], RB).add(' · ' + cb + ' · ').add('VỊ TRÍ ' + pad2_(f.row[C['Cầu']]), RB);
  const nh = nguoiHuy || { ten: f.row[C['Họ tên người yêu cầu']] + ' (' + f.row[C['Số thẻ']] + ') – người yêu cầu', lyDo: lyDo || '' };   // v25a
  m.line().add('🙋 HÃNG HỦY · người hủy: ' + nh.ten, ['b']).line().add('📝 Lý do: ' + (nh.lyDo || '(không ghi)'));
  if (st === 'Đã tiếp nhận') m.line().add('⚠️ Phiếu đã được TIẾP NHẬN' + (f.row[C['NV được phân công']] ? ' – NV ' + f.row[C['NV được phân công']] : '') + ' dừng chuẩn bị, không cấp dịch vụ', ['b']);
  if (st === 'Cần rà soát' || quaHan24_(f.row)) { log_(sh, f.r, '(Phiếu cần rà soát – hủy không gửi thông báo)'); return { ok: true, imLang: true }; }   // v28m
  sendNoiBo_(m);
  if (st === 'Đã tiếp nhận') guiCA2_(msgCA2_(f.row, '❌ HÃNG HỦY – DỪNG CẤP PHIẾU', [['Người hủy: ' + nh.ten], ['Lý do: ' + (nh.lyDo || '(không ghi)'), ['b']],
    f.row[C['NV được phân công']] ? ['👷 NV ' + f.row[C['NV được phân công']] + ' dừng chuẩn bị, không cấp dịch vụ', ['b']] : null], false));
  notifyHang_('❌ ' + cb + ' · vị trí ' + pad2_(f.row[C['Cầu']]) + ': phiếu yêu cầu ' + f.row[0] + ' đã HỦY theo đề nghị của hãng' + (st === 'Đã tiếp nhận' ? ' (phiếu đã được Đội Cầu tiếp nhận)' : '') + '. Người hủy: ' + nh.ten + '. Lý do: ' + (nh.lyDo || '(không ghi)') + '.');
  return { ok: true };
}

/**
 * NV cầu cập nhật trạng thái (cần PIN):
 *  Đã tiếp nhận  – NV cầu tiếp nhận phiếu yêu cầu
 *  Hoàn thành    – bắt buộc ghi THỰC TẾ cấp (loại, giờ mở/đóng, lượng nước) → tự so với order
 *  Không thực hiện / Báo ảo / Hủy – bắt buộc lý do. Báo ảo ≥ 2 lần/30 ngày → tạm dừng thẻ 30 ngày
 */
function confirm_(id, nv, status, thucTe, lyDo, phanCong, opts) {
  opts = opts || {};
  if (TRANG_THAI.indexOf(status) < 0) status = 'Đã tiếp nhận';
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = getSheet_();
    const f = findRow_(sh, r => r[0] === id);
    if (!f) return { ok: false, error: 'Không tìm thấy ' + id };
    const r = f.row, cur = r[C['Trạng thái']];
    if (['Hủy', 'Báo ảo', 'Không thực hiện'].indexOf(cur) >= 0) return { ok: false, error: 'Phiếu đã đóng ("' + cur + '")' };
    if (cur === 'Hoàn thành' && status !== 'Hoàn thành') return { ok: false, error: 'Phiếu đã hoàn thành' };
    if (status === 'Đã tiếp nhận' && cur === 'Đã tiếp nhận') return { ok: false, error: 'Phiếu ' + id + ' đã được tiếp nhận bởi ' + (r[C['NV tiếp nhận']] || 'NV khác') };
    const imLang = cur === 'Cần rà soát' || quaHan24_(r);                     // v28m: phiếu quá 24 giờ – chỉ kiểm soát, KHÔNG thông báo
    if (imLang && status === 'Đã tiếp nhận') return { ok: false, error: 'Phiếu ' + id + ' đã quá 24 giờ sau giờ cấp (Phiếu cần rà soát) – không tiếp nhận; đối chiếu ERP rồi ghi Hoàn thành hoặc Không thực hiện.' };
    if (['Không thực hiện', 'Báo ảo', 'Hủy'].indexOf(status) >= 0 && !String(lyDo || '').trim()) return { ok: false, error: 'Cần ghi lý do' };
    phanCong = String(phanCong || '').trim();
    if (status === 'Đã tiếp nhận' || cur === 'Chờ tiếp nhận') sh.getRange(f.r, C['Trạng thái'] + 1, 1, 3).setValues([[status, nv || '', new Date()]]);
    else sh.getRange(f.r, C['Trạng thái'] + 1).setValue(status);   // giữ tên Trực Đội đã tiếp nhận
    const cb = cbTA_(r), vt = pad2_(r[C['Cầu']]), RB = ['b', DO], B = ['b'];   // v26: TK252/TK253
    const m = new ZMsg_();
    let hang = '';
    if (status === 'Hoàn thành' && !thucTe) {
      log_(sh, f.r, 'Hoàn thành – ' + (nv || ''));
      m.add('🏁 ĐÃ CẤP XONG ' + id, B).add(' · ' + cb + ' · ').add('VỊ TRÍ ' + vt, RB).add(nv ? ' (' + nv + ')' : '');
      m.line().add('→ Nhập ERP theo thực tế cấp', B);
      hang = '🏁 ' + cb + ' · vị trí ' + vt + ': đã cấp xong (' + id + ')';
    } else if (status === 'Hoàn thành') {
      const o = {};
      SVC_LIST.forEach(([k, t]) => {
        const x = thucTe[k];
        if (!x) return;
        o['TT ' + t + ' - loại'] = x.loai;
        if (k === 'nuoc') { o['TT Nước - lượng'] = +x.luong || ''; o['TT Nước - ĐV'] = x.dvLuong || ''; }
        else { o['TT ' + t + ' - từ'] = dt_(x.tu); o['TT ' + t + ' - đến'] = dt_(x.den); o['TT ' + t + ' - phút'] = minutes_(x.tu, x.den); }
      });
      const row2 = r.slice(); Object.keys(o).forEach(h => row2[C[h]] = o[h]);
      const lech = chenhLech_(row2);
      o['Chênh lệch phiếu/thực tế'] = lech.length ? lech.join(' | ') : 'Khớp';
      Object.keys(o).forEach(h => sh.getRange(f.r, C[h] + 1).setValue(o[h]));
      log_(sh, f.r, 'Hoàn thành – ' + (nv || '') + (lech.length ? ' – CHÊNH LỆCH' : ''));
      m.add('🏁 HOÀN THÀNH ' + id, B).add(' · ' + cb + ' · ').add('VỊ TRÍ ' + vt, RB).add(nv ? ' (' + nv + ')' : '');
      SVC_LIST.forEach(([k, t]) => {
        if (!row2[C['TT ' + t + ' - loại']]) return;
        m.line().add('   ' + t + ' thực tế: ' + row2[C['TT ' + t + ' - loại']] +
          (k === 'nuoc' ? (row2[C['TT Nước - lượng']] ? ' · ' + row2[C['TT Nước - lượng']] + (row2[C['TT Nước - ĐV']] === '%' ? '%' : ' ' + row2[C['TT Nước - ĐV']]) : '')
                        : '  ' + row2[C['TT ' + t + ' - từ']] + ' → ' + row2[C['TT ' + t + ' - đến']] + ' (' + row2[C['TT ' + t + ' - phút']] + "')"));
      });
      if (lech.length) { m.line().add('⚠️ CHÊNH LỆCH SO VỚI PHIẾU YÊU CẦU:', RB); lech.forEach(x => m.line().add('• ' + x, B)); m.line().add('→ Nhập ERP theo THỰC TẾ, báo hãng xác nhận', B); }
      hang = '🏁 ' + cb + ' · vị trí ' + vt + ': đã cấp xong (' + id + ')' + (lech.length ? ' – có thay đổi so với phiếu yêu cầu: ' + lech.join('; ') : '');
    } else if (status === 'Đã tiếp nhận') {
      if (phanCong) sh.getRange(f.r, C['NV được phân công'] + 1, 1, 2).setValues([[phanCong, new Date()]]);
      log_(sh, f.r, (opts.auto ? 'TỰ TIẾP NHẬN theo ' + (/^phân công tay/.test(opts.auto) ? opts.auto : 'lịch trực ' + opts.auto) + ' – ' : 'Trực Đội tiếp nhận – ') + (nv || '') + (phanCong ? ' · phân công ' + phanCong : ''));
      m.add('✅ ĐÃ TIẾP NHẬN PHIẾU YC ' + id, B).add(' · ' + cb + ' · ').add('VỊ TRÍ ' + vt, RB);
      m.line().add('Trực Đội: ' + (nv || ''));
      if (phanCong) m.add(' · ').add('Phân công: ' + phanCong, B);
      hang = '✅ ' + cb + ' · vị trí ' + vt + ': Đội Cầu đã TIẾP NHẬN phiếu yêu cầu ' + id;
    } else {
      sh.getRange(f.r, C['Lý do (hủy/sửa/không TH)'] + 1).setValue(status + ': ' + lyDo);
      log_(sh, f.r, status + ' – ' + (nv || '') + ': ' + lyDo);
      m.add((status === 'Báo ảo' ? '🚫 BÁO ẢO ' : status === 'Hủy' ? '❌ HỦY ' : '⛔ KHÔNG THỰC HIỆN ') + id, RB).add(' · ' + cb + ' · ').add('VỊ TRÍ ' + vt, RB);
      m.line().add('Lý do: ' + lyDo, B).add(nv ? ' (' + nv + ')' : '');
      if (status === 'Báo ảo') {
        const n = demBaoAo_(sh, r[C['Số thẻ']]);
        m.line().add('Người yêu cầu: ' + r[C['Số thẻ']] + ' - ' + r[C['Họ tên người yêu cầu']] + ' · ' + n + ' lần báo ảo/30 ngày', B);
        if (n >= 2) {
          const ds = dsBaoAo_(sh, r[C['Số thẻ']]);
          const cb2 = '⚠️ CẢNH BÁO BÁO ẢO: thẻ ' + r[C['Số thẻ']] + ' - ' + r[C['Họ tên người yêu cầu']] + (r[C['Đơn vị (trên thẻ)']] ? ' (' + r[C['Đơn vị (trên thẻ)']] + ')' : '') +
            ' đã báo ảo ' + n + ' lần trong 30 ngày: ' + ds.join(', ') + '. Đề nghị hãng / đơn vị kiểm tra, nhắc nhở người yêu cầu.';
          m.line().add(cb2, RB);
          if (!imLang) notifyHang_({ text: cb2, styles: [{ start: 0, len: cb2.length, st: ['b', DO] }] });
        }
      }
      hang = (status === 'Báo ảo' ? '🚫 ' : '⛔ ') + cb + ' · vị trí ' + vt + ': phiếu yêu cầu ' + id + ' ' + status.toUpperCase() + ' – ' + lyDo;
    }
    if (imLang) { log_(sh, f.r, '(Phiếu cần rà soát – cập nhật không gửi thông báo)'); return { ok: true, imLang: true }; }
    if (status === 'Đã tiếp nhận') {
      m.line().add('❌ Link HỦY phiếu (Trực Đội / người yêu cầu hủy ngay; người khác khai báo thẻ + lý do): ' + huyLink_(id));
      if (!opts.auto) sendZalo_(m, CA2A_() || undefined);                // v29: tự tiếp nhận → tin phiếu ở CA2A đã ghi rõ, không gửi thêm                                // Trực Đội vừa thao tác → chỉ báo nhóm tiếp nhận (CA2A, hoặc CA2 khi chưa tách)
      guiCA2_(msgCA2_(r, '✅ PHÂN CÔNG CẤP DỊCH VỤ', [[opts.auto ? 'Tiếp nhận: tự động theo ' + (/^phân công tay/.test(opts.auto) ? opts.auto : 'lịch trực ' + opts.auto) : 'Trực Đội tiếp nhận: ' + (nv || '')], (x => { const m2 = String(x).match(/^(.+?) \(Đ\) \/ (.+?) \(S\)$/);                     // v32: khoảng giao Đêm/Sáng → ghi rõ 2 người
        return m2 ? ['👷 NV thực hiện (cầu ' + pad2_(r[C['Cầu']]) + '): ' + m2[1] + ' – trực Đêm (Đ) / ' + m2[2] + ' – trực Sáng (S). Khoảng giao ca Đ/S: người đang trực tại cầu thực hiện, 2 NV phối hợp bàn giao.', ['b']]
                  : ['👷 NV thực hiện: ' + x, ['b']]; })(phanCong || r[C['NV được phân công']] || '(Trực Đội phân công trực tiếp)')], true));
    } else {
      sendNoiBo_(m);                                                     // CA2A (hoặc CA2 + Trực Đội khi chưa tách)
      if (r[C['Trạng thái']] === 'Đã tiếp nhận' && status !== 'Hoàn thành')   // phiếu đã giao NV → CA2 phải biết để dừng
        guiCA2_(msgCA2_(r, (status === 'Báo ảo' ? '🚫 BÁO ẢO' : status === 'Hủy' ? '❌ HỦY' : '⛔ KHÔNG THỰC HIỆN') + ' – DỪNG CẤP PHIẾU',
          [['Lý do: ' + lyDo, ['b']], r[C['NV được phân công']] ? ['👷 NV ' + r[C['NV được phân công']] + ' dừng chuẩn bị, không cấp dịch vụ', ['b']] : null], false));
    }
    notifyHang_(hang, status === 'Đã tiếp nhận' ? id : '');
    return { ok: true };
  } finally { lock.releaseLock(); }
}

/** So sánh order với thực tế → danh sách chênh lệch (dùng cho thanh toán / ERP) */
function chenhLech_(r) {
  const out = [], tol = +(P_('ERP_TOL_PHUT') || 10);
  SVC_LIST.forEach(([k, t, ma]) => {
    const o = r[C[t + ' - loại']], a = r[C['TT ' + t + ' - loại']];
    if (!o && !a) return;
    if (o && !a) { out.push(ma + ': phiếu ' + o + ' → KHÔNG CẤP'); return; }
    if (!o && a) { out.push(ma + ': không có trong phiếu → CẤP THÊM ' + a); return; }
    if (o !== a) out.push(ma + ': loại ' + o + ' → ' + a);
    if (k === 'nuoc') {
      const ol = r[C['Nước - lượng']] + ' ' + r[C['Nước - ĐV lượng']], al = r[C['TT Nước - lượng']] + ' ' + r[C['TT Nước - ĐV']];
      if (r[C['TT Nước - lượng']] !== '' && ol !== al) out.push('PWS: lượng ' + ol + ' → ' + al);
    } else {
      const op = +r[C[t + ' - phút']] || 0, ap = +r[C['TT ' + t + ' - phút']] || 0;
      if (Math.abs(op - ap) > tol) out.push(ma + ': ' + op + "' → " + ap + "' (" + (ap > op ? '+' : '') + (ap - op) + "')");
    }
  });
  return out;
}

/* ---------- Danh sách hạn chế (thẻ báo ảo) ---------- */
function hanChe_(soThe) {
  const sh = SpreadsheetApp.openById(P_('SHEET_ID')).getSheetByName(SHEET_BAN);
  if (!sh || sh.getLastRow() < 2) return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const hit = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().find(x => String(x[0]).toUpperCase() === String(soThe).toUpperCase() &&
    (!x[4] || parseD_(x[4] instanceof Date ? x[4] : String(x[4])) >= today));
  return hit ? hit[2] + (hit[4] ? ', đến ' + fmtD_(hit[4] instanceof Date ? hit[4] : parseD_(String(hit[4]))) : '') : '';
}
function themHanChe_(soThe, hoTen, lyDo, soNgay, nguoi) {
  const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
  const sh = ss.getSheetByName(SHEET_BAN) || setupBan_(ss);
  const den = new Date(Date.now() + soNgay * 86400e3);
  sh.appendRow([soThe, hoTen, lyDo, fmtD_(new Date()), fmtD_(den), nguoi || 'BOT']);
}
function dsBaoAo_(sh, soThe) {
  const from = new Date(Date.now() - 30 * 86400e3);
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues()
    .filter(x => x[C['Số thẻ']] === soThe && x[C['Trạng thái']] === 'Báo ảo' && x[1] instanceof Date && x[1] >= from)
    .map(x => x[0] + ' ' + (x[C['CB đi']] || x[C['CB đến']]) + ' ' + fmtD_(x[C['Ngày phục vụ']]));
}
function demBaoAo_(sh, soThe) {
  const from = new Date(Date.now() - 30 * 86400e3), last = sh.getLastRow();
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues()
    .filter(x => x[C['Số thẻ']] === soThe && x[C['Trạng thái']] === 'Báo ảo' && x[1] instanceof Date && x[1] >= from).length;
}

/* ---------- Tiện ích nhật ký ---------- */
function stamp_() { return Utilities.formatDate(new Date(), TZ, 'HH:mm dd/MM'); }
function pad2_(v) { return +v === VT_12B ? '12B' : String(v).padStart(2, '0'); }
function log_(sh, row, text) {
  const c = sh.getRange(row, C['Lịch sử'] + 1), v = String(c.getValue() || '');
  c.setValue((v ? v + '\n' : '') + stamp_() + ' ' + text);
}
/** Tin ngắn gửi nhóm Zalo chung với các hãng (nếu khai báo ZALO_CHAT_ID_HANG) – không kèm thông tin cá nhân */
/** v25: link hủy dành cho hãng – chỉ mở đúng 1 phiếu, không phải link nội bộ (mã t = SHA-256(id + HUY_SALT), 12 ký tự) */
function huyTok_(id) {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('HUY_SALT'); if (!salt) { salt = Utilities.getUuid(); props.setProperty('HUY_SALT', salt); }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(id) + '|' + salt).slice(0, 6).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
const huyLink_ = id => appUrl_() + '#huy=' + id + '&t=' + huyTok_(id);
function notifyHang_(text, huyId) {
  if (!text || (typeof text === 'object' && !text.text) || !P_('ZALO_CHAT_ID_HANG')) return;
  if (huyId) { const them = '\n❌ Hủy phiếu này (quét thẻ HAN người hủy): ' + huyLink_(huyId); if (typeof text === 'object') text = Object.assign({}, text, { text: text.text + them }); else text += them; }
  try { sendZalo_(text, P_('ZALO_CHAT_ID_HANG')); } catch (e) { console.error(e); }
}

/** Danh sách chat_id trong 1 Script Property (cho phép nhiều, cách nhau dấu phẩy/xuống dòng) */
function chatIds_(k) { return String(P_(k) || '').split(/[,;\s]+/).filter(String); }
/**
 * v28 – CHIA LUỒNG TIN (28/12/2026). ZALO_CHAT_ID_CA2 = nhóm CA2 – Điều hành khai thác (thuộc tính cũ ZALO_CHAT_ID_CA4 tự chuyển sang tên mới).
 *  - Có ZALO_CHAT_ID_CA2A (CA2A – Nhóm tiếp nhận dịch vụ phụ trợ T2): mọi tin làm việc (phiếu mới, nhắc, khẩn, đổi vị trí, gộp, ERP, giao ca…)
 *    gửi CA2A; nhóm CA2 chỉ nhận KẾT QUẢ: tin phân công gọn (kèm link báo cấp xong), hủy / không TH / đổi vị trí phiếu ĐÃ tiếp nhận,
 *    tóm tắt giao ca 1–2 dòng. Tin riêng Trực Đội (ZALO_CHAT_ID_TRUC_DOI) chỉ còn 🚨 KHẨN.
 *  - Chưa khai báo / xóa ZALO_CHAT_ID_CA2A → chạy như cũ (CA2 + Trực Đội nhận tất cả).
 */
const CA2A_ = () => String(P_('ZALO_CHAT_ID_CA2A') || '').trim();
const CA6_ = () => String(P_('ZALO_CHAT_ID_CA6') || '').trim();
/** v28j – tin PHIẾU TỒN / CHƯA HOÀN THÀNH (📝, ⛔ quá giờ chưa xác nhận, ⏰ chờ tiếp nhận quá giờ, 🗂 tự đóng) gửi nhóm CA6 để rà soát; chưa khai báo CA6 → như cũ (CA2A) */
/** v31a: danh sách phiếu tồn lúc giao ca KHÔNG gửi CA6 nữa (đã có báo cáo 9h00). Bật lại: Script Property DS_TON_CA6 = 1 */
const tonCA6_ = () => String(P_('DS_TON_CA6') || '0') === '1';
function guiTon_(m) { if (tonCA6_()) return guiRaSoat_(m); console.log('Bỏ gửi danh sách phiếu tồn (DS_TON_CA6 tắt)'); return false; }
function guiRaSoat_(m) { if (CA6_()) { try { return sendZalo_(m, CA6_()); } catch (e) { console.error('CA6: ' + e); } } return sendNoiBo_(m); }   // v28i: nhóm CA6 nhận bản tin giao ca phụ trợ (07:30 / 19:30) – gửi bằng BOT CA6
/** Mã nhóm CA2 – Điều hành khai thác. Thuộc tính cũ ZALO_CHAT_ID_CA4 (tên nhóm trước 28/12/2026) tự chuyển sang ZALO_CHAT_ID_CA2 một lần */
function CA2_() {
  let v = P_('ZALO_CHAT_ID_CA2');
  if (!v && P_('ZALO_CHAT_ID_CA4')) {
    v = P_('ZALO_CHAT_ID_CA4');
    try { const pr = PropertiesService.getScriptProperties(); pr.setProperty('ZALO_CHAT_ID_CA2', v); pr.deleteProperty('ZALO_CHAT_ID_CA4'); console.log('Đã chuyển ZALO_CHAT_ID_CA4 → ZALO_CHAT_ID_CA2'); } catch (e) { console.error(e); }
  }
  return v;
}
/** Gửi nội bộ: CA2A (nếu có) – hoặc như cũ: nhóm CA2 + Trực Đội */
function sendNoiBo_(m) {
  if (CA2A_()) return sendZalo_(m, CA2A_());
  const ok = sendZalo_(m);
  chatIds_('ZALO_CHAT_ID_TRUC_DOI').forEach(id => { try { sendZalo_(m, id); } catch (e) { console.error(e); } });
  return ok;
}
/** Tin KẾT QUẢ cho nhóm CA2 – chỉ gửi khi đã tách nhóm CA2A (chưa tách thì tin đã có ở CA2 qua sendNoiBo_) */
function guiCA2_(m) { if (!m || !CA2A_()) return false; try { return sendZalo_(m); } catch (e) { console.error(e); return false; } }
/** Tin riêng Trực Đội khi đã tách CA2A (chỉ dùng cho 🚨 KHẨN) */
function guiTrucDoiRieng_(m) { if (!CA2A_()) return; chatIds_('ZALO_CHAT_ID_TRUC_DOI').forEach(id => { try { sendZalo_(m, id); } catch (e) { console.error(e); } }); }
/** Tin gọn gửi CA2: dịch vụ, giờ, vị trí, NV thực hiện; kèm link báo cấp xong (nội bộ) */
/** v28l: phiếu còn trong thời gian phục vụ (giờ đóng cấp chưa quá 30 phút; không ghi giờ: gửi chưa quá 12 giờ) – chỉ khi đó mới báo nhóm CA2 */
function conHieuLuc_(r) {
  const g = khungGio_(r, ngayPhieu_(r)), now = Date.now();
  if (g) return g.den >= now - 30 * 60e3;
  return r[1] instanceof Date ? now - r[1].getTime() <= 12 * 3600e3 : true;
}
function msgCA2_(r, tieuDe, dong, luuY) {
  // v28d – mẫu anh Thanh Nam chốt 28/12/2026: tiêu đề + SỐ phiếu / * VỊ TRÍ · CB · ngày / • dịch vụ / Trực Đội, NV / Lưu ý
  if (!conHieuLuc_(r)) { console.log('Bỏ tin CA2 (phiếu đã quá giờ cấp): ' + r[0] + ' – ' + tieuDe); return null; }   // v28l: xử lý phiếu cũ không báo CA2
  const m = new ZMsg_(), B = ['b'], RB = ['b', DO];
  m.add(tieuDe + ' SỐ ' + r[0], RB);
  m.line().add('* VỊ TRÍ ' + pad2_(r[C['Cầu']]) + ' · ' + cbTA_(r) + ' · ' + fmtD_(r[C['Ngày phục vụ']]).slice(0, 5), B);
  const hm = x => x instanceof Date ? Utilities.formatDate(x, TZ, 'HH:mm') : String(x || '').slice(-5);
  SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).forEach(([k, t, ma]) => m.line().add('• ' + ma + ' ' + r[C[t + ' - loại']], RB)
    .add((k !== 'nuoc' && r[C[t + ' - thiết bị']] ? ' (' + r[C[t + ' - thiết bị']] + ')' : '') +
      (k === 'nuoc' ? (r[C['Nước - lượng']] ? ' · ' + r[C['Nước - lượng']] + (r[C['Nước - ĐV lượng']] === '%' ? '%' : ' ' + (r[C['Nước - ĐV lượng']] || '')) : '')
                    : (r[C[t + ' - từ']] ? ' · ' + hm(r[C[t + ' - từ']]) + '–' + hm(r[C[t + ' - đến']]) : ''))));
  const lanh = lanhRow_(r); if (lanh) m.line().add(lanh, RB);                     // v33: PCA trời lạnh
  (dong || []).filter(Boolean).forEach(x => m.line().add(x[0], x[1] || []));
  if (luuY) m.line().add('Lưu ý: ', B).add('Báo Trực Đội hoặc hãng chủ động hủy phiếu (nếu có) và cập nhật ERP (nếu cấp xong).');
  return m;
}
/** Gửi thử 1 tin tới Trực Đội (kiểm tra ZALO_CHAT_ID_TRUC_DOI) */
function guiThuTrucDoi() {
  const ids = chatIds_('ZALO_CHAT_ID_TRUC_DOI');
  if (!ids.length) return console.log('Chưa khai báo ZALO_CHAT_ID_TRUC_DOI');
  ids.forEach(id => console.log(id, sendZalo_('✅ Test BOT: Trực Đội sẽ nhận Phiếu yêu cầu dịch vụ phụ trợ tại đây.', id)));
}
/** Danh sách NV nhóm CA2 (sheet DS_NV_CA2, cột A) cho Trực Đội chọn khi phân công */
function nvList_() {
  try {
    const sh = SpreadsheetApp.openById(P_('SHEET_ID')).getSheetByName(SHEET_NV);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(x => String(x[0]).trim()).filter(String);
  } catch (e) { return []; }
}
/* ======================= 4. BOT ZALO ======================= */
/**
 * Bộ dựng tin nhắn có định dạng Zalo (text_styles): in đậm "b", màu đỏ "c_db342e".
 * Vị trí ký tự tính theo đơn vị JavaScript (UTF-16). Nếu Zalo đếm lệch (emoji), đặt
 * Script Property ZALO_OFFSET = codepoint.
 */
const DO = 'c_db342e';
function ZMsg_() { this.text = ''; this.styles = []; }
ZMsg_.prototype.len_ = function (s) { return P_('ZALO_OFFSET') === 'codepoint' ? Array.from(s).length : s.length; };
ZMsg_.prototype.add = function (s, st) {
  s = String(s);
  if (st && s) this.styles.push({ start: this.len_(this.text), len: this.len_(s), st: st });
  this.text += s; return this;
};
ZMsg_.prototype.line = function () { if (this.text) this.text += '\n'; return this; };

/** Tin order gửi nhóm CA2A: VỊ TRÍ + DỊCH VỤ chữ đỏ đậm; cảnh báo, mã order in đậm */
function msgOrder_(r, old, lyDo, nguoiKhac, pre) {
  const m = new ZMsg_(), B = ['b'], RB = ['b', DO];
  if (pre) pre(m);
  if (old) {
    m.add('✏️ SỬA PHIẾU YC ' + r[0], RB).add(' (thay ' + old[0] + ' – ' + old[C['Trạng thái']] + ')', B);
    const diff = [];
    SVC_LIST.forEach(([k, t, ma]) => {
      const a = [old[C[t + ' - loại']], k !== 'nuoc' ? old[C[t + ' - thiết bị']] : '', old[C[t + ' - từ']], old[C[t + ' - đến']], k === 'nuoc' && old[C['Nước - lượng']] ? old[C['Nước - lượng']] + ' ' + old[C['Nước - ĐV lượng']] : ''].filter(String).join(' ');
      const b = [r[C[t + ' - loại']], k !== 'nuoc' ? r[C[t + ' - thiết bị']] : '', r[C[t + ' - từ']], r[C[t + ' - đến']], k === 'nuoc' && r[C['Nước - lượng']] ? r[C['Nước - lượng']] + ' ' + r[C['Nước - ĐV lượng']] : ''].filter(String).join(' ');
      if (a !== b) diff.push(ma + ': ' + (a || 'không') + ' → ' + (b || 'KHÔNG'));
    });
    if (pad2_(old[C['Cầu']]) !== pad2_(r[C['Cầu']])) diff.push('Vị trí ' + pad2_(old[C['Cầu']]) + ' → ' + pad2_(r[C['Cầu']]));
    diff.forEach(x => m.line().add('• ' + x, B));
    if (lyDo) m.line().add('Lý do sửa: ' + lyDo);
    if (nguoiKhac) m.line().add('⚠️ Người sửa khác người yêu cầu ban đầu (' + old[C['Số thẻ']] + ' - ' + old[C['Họ tên người yêu cầu']] + ')', ['b']);
    m.line();
  }
  m.add('🔔 PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ ', B).add(r[0], B).add(TU_TN_.some(x => x.id === r[0]) ? ' · ĐÃ TỰ TIẾP NHẬN THEO LỊCH TRỰC' : ' · CHỜ TIẾP NHẬN', B);
  m.line().add('📅 ' + fmtD_(r[C['Ngày phục vụ']]) + ' · ').add('VỊ TRÍ ' + pad2_(r[C['Cầu']]) + ' (T2)', RB);
  if (r[C['CB đến']]) m.line().add('🛬 ĐẾN: ').add(r[C['CB đến']], B).add(' ' + r[C['Chặng đến']]);
  if (r[C['CB đi']]) m.line().add('🛫 ĐI: ').add(r[C['CB đi']], B).add(' ' + r[C['Chặng đi']]);
  if (taLine_(r)) m.line().add(taLine_(r), RB);                                   // v26
  const tb = [r[C['Số ĐK tàu bay']], r[C['Loại tàu bay']]].filter(String).join(' · ');
  if (tb) m.line().add('✈️ ' + tb);
  [['⚡', 'Điện'], ['💧', 'Nước'], ['🌬', 'Khí']].forEach(([ic, k]) => {
    if (!r[C[k + ' - loại']]) return;
    let dv = k.toUpperCase() + ': ' + r[C[k + ' - loại']] + (k !== 'Nước' && r[C[k + ' - thiết bị']] ? ' · ' + r[C[k + ' - thiết bị']] : '');
    if (k === 'Nước' && r[C['Nước - lượng']]) dv += ' · ' + r[C['Nước - lượng']] + (r[C['Nước - ĐV lượng']] === '%' ? '%' : ' ' + r[C['Nước - ĐV lượng']]);
    m.line().add(ic + ' ').add(dv, RB);
    if (r[C[k + ' - từ']]) m.add('  ' + r[C[k + ' - từ']] + ' → ' + r[C[k + ' - đến']]);
  });
  if (r[C['Ghi chú']]) m.line().add('📝 ' + r[C['Ghi chú']]);
  const lanh = lanhRow_(r); if (lanh) m.line().add(lanh, RB);                     // v33
  const cb = canhBaoTB_(r);
  if (cb) cb.split('\n').forEach(x => m.line().add(x, B));
  m.line().add('👤 ' + r[C['Số thẻ']] + ' - ' + r[C['Họ tên người yêu cầu']] + ' · ' + Utilities.formatDate(r[1], TZ, 'HH:mm dd/MM'));
  if (r[C['Nguồn tên/số thẻ']] === 'Sửa tay') m.line().add('⚠️ Tên/số thẻ đã sửa tay – NV cầu đối chiếu thẻ khi phục vụ', B);
  if (r[C['Nguồn tên/số thẻ']] === 'Nhập tay (không ảnh)') m.line().add('⚠️ Người yêu cầu NHẬP TAY số thẻ, họ tên (không gửi ảnh thẻ) – NV cầu đối chiếu thẻ khi phục vụ', B);
  const sat = giaoCaSat_(r); if (sat) m.line().add(sat, RB);
  const tu = TU_TN_.find(x => x.id === r[0]);                               // v29: đã có lịch trực → tự tiếp nhận, không cần link
  if (tu) m.line().add('🤖 TỰ TIẾP NHẬN ' + (tu.nguon === 'tay' ? 'THEO PHÂN CÔNG TAY ' + tu.ca : 'THEO LỊCH TRỰC ' + tu.ca + ' ' + tu.ngay.slice(8) + '/' + tu.ngay.slice(5, 7)) + ': phân công ' + tu.ten + ' (vị trí ' + pad2_(r[C['Cầu']]) + ' – ' + tu.vt + ')', RB);
  else m.line().add('👉 Trực Đội bấm để TIẾP NHẬN & PHÂN CÔNG: ', B).add(appUrl_() + '#tn=' + r[0] + '&nv=' + staffKey_());
  return m;
}


/**
 * Gửi tin Zalo (mặc định nhóm CA2; truyền chatIdOverride để gửi CA2A / nhóm hãng / Trực Đội) – gọi ngay khi có form gửi lên (trigger theo sự kiện).
 * Viết theo Zalo Bot Platform: bot-api.zaloplatforms.com/bot<TOKEN>/sendMessage.
 * Nếu BOT_CA đang dùng hàm gửi khác → chỉ thay nội dung hàm này.
 */
function sendZalo_(msg, chatIdOverride) {
  const chatId = chatIdOverride || CA2_();
  const token = (chatId && (chatId === CA2A_() || chatId === CA6_()) && P_('ZALO_BOT_TOKEN_CA2A')) || P_('ZALO_BOT_TOKEN');   // v28a/v28i: nhóm CA2A, CA6 dùng BOT thứ 2 (BOT CA6)   // v28a: nhóm CA2A có thể dùng BOT thứ 2 (BOT 1 tối đa 3 nhóm)
  if (!token || !chatId) { console.warn('Chưa cấu hình BOT Zalo'); return false; }
  const text = (typeof msg === 'string' ? msg : msg.text).slice(0, 2000);
  const styles = typeof msg === 'string' ? [] : msg.styles;
  const send = body => {
    const res = UrlFetchApp.fetch('https://bot-api.zaloplatforms.com/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body) });
    console.log(res.getResponseCode(), res.getContentText());
    return res.getResponseCode() === 200 && /"ok"\s*:\s*true/.test(res.getContentText());
  };
  if (styles.length && send({ chat_id: chatId, text: text, text_styles: styles })) return true;
  return send({ chat_id: chatId, text: text });               // dự phòng: gửi chữ thường nếu định dạng bị từ chối
}

/** Gửi thử 1 tin order mẫu có định dạng (chữ đỏ đậm) vào nhóm CA2A (chưa tách: CA2) */
function guiThuDinhDang() {
  const r = HEADERS.map(() => '');
  const set = (h, v) => r[C[h]] = v;
  r[0] = 'CA-TEST'; r[1] = new Date();
  set('Ngày phục vụ', new Date()); set('Cầu', 18); set('CB đi', 'VN245'); set('Chặng đi', 'HAN-SGN');
  set('Số ĐK tàu bay', 'VNA862'); set('Loại tàu bay', 'A321');
  set('Điện - loại', '90KVA'); set('Điện - từ', '19/12/2026 07:00'); set('Điện - đến', '19/12/2026 08:00');
  set('Nước - loại', 'Under 200 seats'); set('Nước - lượng', 80); set('Nước - ĐV lượng', '%');
  set('Số thẻ', 'HAN.00000'); set('Họ tên người yêu cầu', 'TIN THỬ ĐỊNH DẠNG'); set('Nguồn tên/số thẻ', 'Sửa tay');
  const m = msgOrder_(r);
  console.log(m.text); console.log(JSON.stringify(m.styles));
  console.log(sendZalo_(m));
}
function layChatIdNhomCA2() {
  console.log(UrlFetchApp.fetch('https://bot-api.zaloplatforms.com/bot' + P_('ZALO_BOT_TOKEN') + '/getUpdates',
    { method: 'post', contentType: 'application/json', payload: '{}', muteHttpExceptions: true }).getContentText());
}
/**
 * LẤY CHAT_ID NHÓM ZALO CHUNG VỚI CÁC HÃNG (ZALO_CHAT_ID_HANG)
 * Cách dùng: trong nhóm hãng, nhắn 1 tin CÓ TAG @BOT → trong vòng 1–2 phút chạy hàm này → xem Nhật ký thực thi.
 * BOT không trả lời tin nhắn (chỉ gửi thông báo), nên không thấy BOT phản hồi là bình thường.
 */
function layChatIdNhomHang() {
  const url = 'https://bot-api.zaloplatforms.com/bot' + P_('ZALO_BOT_TOKEN') + '/getUpdates';
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ timeout: 30 }), muteHttpExceptions: true });
  const txt = res.getContentText(); let js = {};
  try { js = JSON.parse(txt); } catch (e) { return console.log('Phản hồi lạ: ' + txt); }
  if (!js.ok) {
    console.log('Zalo trả lỗi: ' + txt);
    if (/408|timeout/i.test(txt)) console.log('→ Chưa có tin mới. Vào nhóm hãng nhắn 1 tin có tag @BOT rồi chạy lại NGAY.');
    if (/webhook/i.test(txt)) console.log('→ BOT đang gắn webhook ở dự án khác nên không dùng getUpdates được. Báo em để xử lý.');
    return;
  }
  const seen = {}, walk = o => { if (!o || typeof o !== 'object') return;
    if (o.chat && o.chat.id) { const m = o; seen[o.chat.id] = { loai: o.chat.chat_type || o.chat.type || '', tieuDe: o.chat.title || o.chat.display_name || '', tu: (m.from && (m.from.display_name || m.from.name)) || '', noiDung: m.text || '' }; }
    Object.keys(o).forEach(k => walk(o[k])); };
  walk(js.result);
  const ids = Object.keys(seen);
  if (!ids.length) return console.log('Không thấy tin nhắn nào. Nhắn lại 1 tin có tag @BOT trong nhóm hãng rồi chạy ngay. Dữ liệu: ' + txt);
  ids.forEach(id => console.log('chat_id = ' + id + ' | ' + JSON.stringify(seen[id]) + (id === CA2_() ? '  ← đây là nhóm CA2' : '')));
  console.log('→ Copy chat_id của NHÓM HÃNG (loại GROUP, không phải CA2) vào Thuộc tính tập lệnh ZALO_CHAT_ID_HANG, rồi chạy guiThuNhomHang.');
}
function guiThuNhomHang() {
  if (!P_('ZALO_CHAT_ID_HANG')) return console.log('Chưa khai báo ZALO_CHAT_ID_HANG');
  console.log(sendZalo_('✅ BOT Phiếu yêu cầu dịch vụ phụ trợ – Đội Cầu hành khách Nội Bài: kết nối nhóm thành công. Nhóm sẽ nhận thông báo khi phiếu yêu cầu được tiếp nhận / hoàn thành / hủy.', P_('ZALO_CHAT_ID_HANG')));
}
function guiThuZalo() { console.log(sendZalo_('✅ Test BOT: ứng dụng Phiếu yêu cầu dịch vụ phụ trợ → nhóm CA2 kết nối thành công.')); }
/** v28: LẤY CHAT_ID NHÓM CA2A – thêm BOT vào nhóm CA2A, nhắn 1 tin có tag @BOT trong nhóm, chạy hàm này NGAY (1–2 phút) → xem Nhật ký */
function layChatIdNhomCA2A() {
  const tk = P_('ZALO_BOT_TOKEN_CA2A') || P_('ZALO_BOT_TOKEN');           // v28a: ưu tiên BOT thứ 2 nếu đã khai báo
  console.log('Đang đọc tin của ' + (P_('ZALO_BOT_TOKEN_CA2A') ? 'BOT thứ 2 (ZALO_BOT_TOKEN_CA2A)' : 'BOT chính (ZALO_BOT_TOKEN)'));
  const res = UrlFetchApp.fetch('https://bot-api.zaloplatforms.com/bot' + tk + '/getUpdates',
    { method: 'post', contentType: 'application/json', payload: JSON.stringify({ timeout: 30 }), muteHttpExceptions: true });
  const txt = res.getContentText(); let js = {};
  try { js = JSON.parse(txt); } catch (e) { return console.log('Phản hồi lạ: ' + txt); }
  if (!js.ok) return console.log('Zalo trả lỗi: ' + txt + (/408|timeout/i.test(txt) ? '\n→ Chưa có tin mới: vào nhóm CA2A nhắn 1 tin có tag @BOT rồi chạy lại NGAY.' : '') +
    (/webhook/i.test(txt) ? '\n→ BOT này đang gắn webhook ở dự án khác – dùng BOT mới riêng cho CA2A.' : ''));
  const seen = {}, walk = o => { if (!o || typeof o !== 'object') return;
    if (o.chat && o.chat.id) seen[o.chat.id] = { loai: o.chat.chat_type || o.chat.type || '', tieuDe: o.chat.title || o.chat.display_name || '', noiDung: o.text || '' };
    Object.keys(o).forEach(k => walk(o[k])); };
  walk(js.result);
  const ten = { ZALO_CHAT_ID_CA2: 'nhóm CA2', ZALO_CHAT_ID_HANG: 'nhóm hãng', ZALO_CHAT_ID_CA2A: 'nhóm CA2A (đã khai báo)' };
  const ids = Object.keys(seen); if (!ids.length) return console.log('Không thấy tin nào. Nhắn lại 1 tin có tag @BOT trong nhóm CA2A rồi chạy ngay.');
  ids.forEach(id => { const k = Object.keys(ten).find(x => P_(x) === id); console.log('chat_id = ' + id + ' | ' + JSON.stringify(seen[id]) + (k ? '  ← ' + ten[k] : '')); });
  console.log('→ Copy chat_id của NHÓM CA2A (loại GROUP, chưa có ghi chú ←) vào Script Properties ZALO_CHAT_ID_CA2A, rồi chạy guiThuCA2A.');
}
function guiThuCA2A() {
  if (!CA2A_()) return console.log('Chưa khai báo ZALO_CHAT_ID_CA2A');
  console.log(sendZalo_('✅ BOT Phiếu yêu cầu dịch vụ phụ trợ: nhóm CA2A – Tiếp nhận dịch vụ phụ trợ T2 kết nối thành công. Từ nay phiếu mới, nhắc, cảnh báo gửi tại đây; nhóm CA2 chỉ nhận tin phân công và kết quả.', CA2A_()));
}

/** Kiểm tra đọc thẻ: tải 1 ảnh thẻ lên Drive, dán ID file vào đây rồi Run */
function thuDocThe() {
  const id = 'DAN_ID_ANH_THE_VAO_DAY';
  const b = DriveApp.getFileById(id).getBlob();
  console.log(JSON.stringify(scanCard_('data:image/jpeg;base64,' + Utilities.base64Encode(b.getBytes())), null, 2));
}

/* ======================= 5. CÀI ĐẶT & PHÂN TÍCH ======================= */
function caiDatBanDau() {
  const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
  if (!ss.getSheetByName(SHEET_ORDER)) setupSheet_(ss);
  setupSummary_(ss);
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'banTinCuoiCa').forEach(t => ScriptApp.deleteTrigger(t));   // v23g: giao ca chạy trong vòng 5 phút, không dùng trigger riêng
}

function setupSheet_(ss) {
  const sh = ss.insertSheet(SHEET_ORDER);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold')
    .setBackground('#0b3d6e').setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
  sh.setFrozenRows(1); sh.setFrozenColumns(1);
  const col = C['Trạng thái'] + 1, rng = sh.getRange(2, col, 5000, 1);
  rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(TRANG_THAI, true).build());
  const rule = (t, c) => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(t).setBackground(c).setRanges([rng]).build();
  sh.setConditionalFormatRules([rule('Chờ tiếp nhận', '#fde3c8'), rule('Đã tiếp nhận', '#bbdefb'), rule('Hoàn thành', '#c8e6c9'), rule('Hủy', '#e0e0e0')]);
  sh.getRange(2, 2, 5000, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange(2, C['Ngày phục vụ'] + 1, 5000, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, C['Thời gian tiếp nhận'] + 1, 5000, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  ['Điện - từ', 'Điện - đến', 'Nước - từ', 'Nước - đến', 'Khí - từ', 'Khí - đến'].forEach(h => sh.getRange(2, C[h] + 1, 5000, 1).setNumberFormat('@'));
  return sh;
}

/** TONG_HOP: thống kê tháng hiện tại theo hãng – số order, số lần và tổng phút từng dịch vụ */
function setupSummary_(ss) {
  const s = ss.getSheetByName(SHEET_SUM) || ss.insertSheet(SHEET_SUM);
  s.clear();
  const L = c => columnLetter_(C[c] + 1), O = "'" + SHEET_ORDER + "'!";
  s.getRange('A1').setValue('TỔNG HỢP PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ – CẦU T2 – THÁNG HIỆN TẠI').setFontWeight('bold').setFontSize(13);
  const q = 'select Col' + (C['Hãng'] + 1) + ', count(Col1), count(Col' + (C['Điện - loại'] + 1) + '), sum(Col' + (C['Điện - phút'] + 1) +
    '), count(Col' + (C['Nước - loại'] + 1) + '), count(Col' + (C['Khí - loại'] + 1) + '), sum(Col' + (C['Khí - phút'] + 1) + ')' +
    ' where Col1 is not null and Col' + (C['Trạng thái'] + 1) + " <> 'Hủy' and month(Col" + (C['Ngày phục vụ'] + 1) + ')+1="&MONTH(TODAY())&" and year(Col' +
    (C['Ngày phục vụ'] + 1) + ')="&YEAR(TODAY())&" group by Col' + (C['Hãng'] + 1) + ' order by count(Col1) desc' +
    " label Col" + (C['Hãng'] + 1) + " 'Hãng', count(Col1) 'Số phiếu', count(Col" + (C['Điện - loại'] + 1) + ") 'Lần Điện', sum(Col" + (C['Điện - phút'] + 1) +
    ") 'Phút Điện', count(Col" + (C['Nước - loại'] + 1) + ") 'Lần Nước', count(Col" + (C['Khí - loại'] + 1) + ") 'Lần Khí', sum(Col" + (C['Khí - phút'] + 1) + ") 'Phút Khí'";
  s.getRange('A3').setFormula('=IFERROR(QUERY({' + O + 'A2:' + L('Thiết bị') + '},"' + q + '",0),"Chưa có phiếu trong tháng")');
  s.getRange('J3').setValue('Phiếu chờ tiếp nhận').setFontWeight('bold');
  s.getRange('J4').setFormula('=COUNTIF(' + O + L('Trạng thái') + '2:' + L('Trạng thái') + ',"Chờ tiếp nhận")');
  s.getRange('J6').setValue('Theo loại dịch vụ').setFontWeight('bold');
  s.getRange('J7:K12').setValues([['180KVA', ''], ['Above 200 seats', ''], ['Under 200 seats', ''], ['90T', ''], ['45T', ''], ['', '']]);
  ['Điện', 'Nước', 'Nước', 'Khí', 'Khí'].forEach((k, i) =>
    s.getRange(7 + i, 11).setFormula('=COUNTIFS(' + O + L(k + ' - loại') + ':' + L(k + ' - loại') + ',J' + (7 + i) + ',' + O + L('Trạng thái') + ':' + L('Trạng thái') + ',"<>Hủy")'));
}

/** Ngày chính thức áp dụng app (Script Property NGAY_AP_DUNG, dd/MM/yyyy) – mặc định 19/12/2026 */
function ngayApDung_() { const d = parseD_(P_('NGAY_AP_DUNG') || '19/12/2026'); d.setHours(0, 0, 0, 0); return d; }

/** v23g: trigger cũ 07:50/19:50 gọi tới đây → tự gỡ trigger, không gửi (bản tin đã gửi lúc giao ca 07:30/19:30). */
function banTinCuoiCa() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'banTinCuoiCa').forEach(t => ScriptApp.deleteTrigger(t));
  console.log('Đã gỡ lịch 07:50/19:50. Bản tin giao ca nay gửi lúc 07:30 và 19:30.');
}
/** v23g: tin giao ca, chạy 1 lần/mốc trong khoảng 07:30–08:29 và 19:30–20:29 */
function giaoCa_(now) {
  now = now || new Date();
  const p = now.getHours() * 60 + now.getMinutes(), moc = GIAO_CA.find(x => p >= x && p < x + 60);
  if (moc === undefined) return;
  const khoa = Utilities.formatDate(now, TZ, 'yyyyMMdd') + '-' + moc;
  if (P_('GIAO_CA_LAST') === khoa) return;
  PropertiesService.getScriptProperties().setProperty('GIAO_CA_LAST', khoa);
  try { doiKhopERP(); } catch (e) { console.error('Đối khớp ERP trước giao ca: ' + e); }   // v23h: tự hoàn thành theo ERP trước khi lập bản tin
  try { banTinCuoiCa_(); } catch (e) { console.error('Bản tin giao ca: ' + e); }
  try { chuyenCanRaSoat_(now); } catch (e) { console.error('Chuyển phiếu cần rà soát: ' + e); }
  try { guiChuaHoanThanh_(now); } catch (e) { console.error('Phiếu chưa hoàn thành: ' + e); }
  try { kiemTraLo_(now, moc); } catch (e) { console.error('Rà soát đầu ca: ' + e); }
}
/** Chạy tay: gửi lại toàn bộ tin giao ca ngay lúc bấm */
function guiLaiTinGiaoCa() { try { doiKhopERP(); } catch (e) { console.error(e); } banTinCuoiCa_(); guiChuaHoanThanh_(new Date()); guiLaiRaSoatDauCa(); }
/** Chạy tay: tự hoàn thành theo ERP + gửi danh sách phiếu còn lại */
function hoanThanhTheoERP() { doiKhopERP(); guiChuaHoanThanh_(new Date()); }
function banTinCuoiCa_() {
  const sh = getSheet_(); if (sh.getLastRow() < 2) return;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues();
  const now = new Date(), from = new Date(now - 12 * 3600e3), ad = ngayApDung_();
  const ca = v.filter(r => r[1] instanceof Date && r[1] >= from && r[1] >= ad && r[C['Trạng thái']] !== 'Hủy');
  const hdBT = docHD_(), henBT = v.filter(r => r[0] && r[C['Trạng thái']] === 'Chờ tiếp nhận' && hdBT[r[0]]);
  const cho = v.filter(r => r[0] && r[C['Trạng thái']] === 'Chờ tiếp nhận' && !hdBT[r[0]]);
  const choCa = cho.filter(r => r[1] instanceof Date && r[1] >= from), choTon = cho.filter(r => !(r[1] instanceof Date && r[1] >= from));
  const cnt = k => ca.filter(r => r[C[k]]).length;
  const byHang = {}; ca.forEach(r => { const h = r[C['Hãng']] || '?'; byHang[h] = (byHang[h] || 0) + 1; });
  // Đã tiếp nhận nhưng chưa hoàn thành (bắt trường hợp Trực Đội quên chuyển CA2 / NV quên bấm Hoàn thành)
  const pdt = x => { if (x instanceof Date) return x; const m = String(x || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) : null; };
  const hetGio = r => { const t = ['Điện - đến', 'Khí - đến'].map(h => pdt(r[C[h]])).filter(Boolean);
    if (t.length) return new Date(Math.max.apply(null, t));
    const d = r[C['Ngày phục vụ']]; return d instanceof Date ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59) : null; };
  const daTN = v.filter(r => r[0] && r[C['Trạng thái']] === 'Đã tiếp nhận' && r[1] instanceof Date && r[1] >= ad);
  const quaGio = daTN.filter(r => { const h = hetGio(r); return h && h < now; });
  const dsTN = list => list.length ? ' → ' + list.slice(0, 10).map(r => r[0] + '/' + cbTA_(r) + ' (' + (r[C['NV được phân công']] || 'chưa ghi NV') + ')').join(', ') + (list.length > 10 ? ' (+' + (list.length - 10) + ' phiếu khác)' : '') : '';
  const ds = list => list.length ? ' → ' + list.slice(0, 10).map(r => r[0] + '/' + cbTA_(r)).join(', ') + (list.length > 10 ? ' (+' + (list.length - 10) + ' phiếu khác)' : '') : '';
  // Phiếu báo sớm chưa phục vụ, chưa tới TOBT → bàn giao ca sau
  const somCS = v.map(r => {
    if (!r[0] || ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) < 0) return null;
    const m = String(r[C['Lịch sử']]).match(/PHIẾU BÁO SỚM – TOBT (\d{2}):(\d{2}) (\d{2})\/(\d{2})/); if (!m) return null;
    let t = new Date(now.getFullYear(), m[4] - 1, +m[3], +m[1], +m[2]); if (now - t > 180 * 864e5) t = new Date(now.getFullYear() + 1, m[4] - 1, +m[3], +m[1], +m[2]);
    return t > now ? r[0] + '/' + cbTA_(r) + ' vị trí ' + pad2_(r[C['Cầu']]) + ' TOBT ' + m[1] + ':' + m[2] + ' ' + m[3] + '/' + m[4] : null;
  }).filter(Boolean);
  let erp = '';
  try {
    const t = doiKhopERP(), soNgay = Math.min(+(P_('ERP_SO_NGAY') || 7), Math.floor((now - ad) / 864e5) + 1);
    erp = '• Đối khớp ERP (từ ' + Utilities.formatDate(ad, TZ, 'dd/MM') + ', ' + soNgay + ' ngày): ' + t.khop + ' khớp · ' + t.vuot + ' vượt phiếu · ' + t.khacLoai + ' khác loại · ' +
      t.khongOrder + ' cấp không có phiếu · ' + t.khongSuDung + ' không sử dụng';
  } catch (e) { console.error(e); }
  const hangHuy = v.filter(r => r[0] && r[C['Trạng thái']] === 'Hủy' && /^Người yêu cầu hủy/.test(String(r[C['Lý do (hủy/sửa/không TH)']]))).map(r => {   // v25a: kiểm soát phiếu hãng hủy
    const ls = String(r[C['Lịch sử']]).split('\n'), dong = ls.filter(x => /Người yêu cầu hủy/.test(x)).pop() || '', m = dong.match(/^(\d{2}):(\d{2}) (\d{2})\/(\d{2})/);
    if (!m) return null; const t = new Date(now.getFullYear(), +m[4] - 1, +m[3], +m[1], +m[2]); if (t > now) t.setFullYear(t.getFullYear() - 1);
    if (t < from) return null;
    const ly = String(r[C['Lý do (hủy/sửa/không TH)']]).replace(/^Người yêu cầu hủy:?\s*/, '').replace(/\s*\[.*$/, '') || '(không ghi lý do)';
    return { id: r[0], cb: cbTA_(r), ly, daTN: /Trực Đội tiếp nhận/.test(r[C['Lịch sử']]) };
  }).filter(Boolean);
  if (CA2A_()) guiCA2_('📊 Phụ trợ T2 – ca ' + (now.getHours() < 12 ? 'đêm' : 'ngày') + ' ' + Utilities.formatDate(now, TZ, 'dd/MM') + ': ' + ca.length + ' phiếu (⚡' + cnt('Điện - loại') + ' · 💧' + cnt('Nước - loại') + ' · 🌬' + cnt('Khí - loại') + ')' +
    ' · chờ tiếp nhận ' + cho.length + ' · đã tiếp nhận chưa hoàn thành ' + daTN.length + (quaGio.length ? ' (⚠️ ' + quaGio.length + ' quá giờ)' : '') + '\n👉 Chi tiết, danh sách tồn: nhóm CA2A.');
  const banTin = [
    '📊 BẢN TIN PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ – CA ' + (now.getHours() < 12 ? 'ĐÊM' : 'NGÀY') + ' ' + Utilities.formatDate(now, TZ, 'dd/MM/yyyy'),
    '• Phiếu yêu cầu trong ca: ' + ca.length + ' phiếu – số lượt dịch vụ: ⚡' + cnt('Điện - loại') + ' · 💧' + cnt('Nước - loại') + ' · 🌬' + cnt('Khí - loại'),
    '• Theo hãng: ' + (Object.keys(byHang).map(h => h + ' ' + byHang[h]).join(', ') || '—'),
    '• Chờ tiếp nhận của ca: ' + choCa.length + ds(choCa),
    '• Tồn từ ca trước chưa tiếp nhận: ' + choTon.length + ds(choTon),
    '• Đã tiếp nhận, chưa hoàn thành: ' + daTN.length + (quaGio.length ? ' – ⚠️ ' + quaGio.length + ' phiếu NV chưa bấm Hoàn thành dù đã QUÁ GIỜ đóng cấp, ERP chưa có bản ghi (danh sách kèm link gửi ngay sau)' : ''),
    somCS.length ? '• 📌 Phiếu BÁO SỚM bàn giao ca sau: ' + somCS.length + ' → ' + somCS.slice(0, 10).join(', ') : '',
    henBT.length ? '• ⏳ Đang hẹn báo (chưa đến giờ, BOT tự chuyển): ' + henBT.length + ' → ' + henBT.slice(0, 10).map(r => r[0] + '/' + cbTA_(r) + ' lúc ' +
      Utilities.formatDate(new Date(hdBT[r[0]].hen), TZ, 'HH:mm dd/MM')).join(', ') + (henBT.length > 10 ? ' (+' + (henBT.length - 10) + ')' : '') : '',
    hangHuy.length ? '• ❌ Hãng hủy trong ca: ' + hangHuy.length + ' phiếu (' + hangHuy.filter(x => x.daTN).length + ' phiếu đã tiếp nhận) → ' + hangHuy.slice(0, 10).map(x => x.id + '/' + x.cb + ' – ' + x.ly).join('; ') + (hangHuy.length > 10 ? ' (+' + (hangHuy.length - 10) + ')' : '') : '',
    erp,
    '👉 Ca sau rà soát, cập nhật trạng thái trước khi bàn giao.'
  ].filter(String).join('\n');
  sendZalo_(banTin, CA2A_() || undefined);
  if (CA6_()) { try { sendZalo_(banTin, CA6_()); } catch (e) { console.error('Bản tin CA6: ' + e); } }   // v28i
  try { xuLyPhieuCu_(true, true); } catch (er) { console.error('Rà phiếu khi giao ca: ' + er); }   // v23c: tự chạy khi giao ca
}

/**
 * Chạy 1 LẦN trước khi phát QR chính thức: chuyển mọi phiếu đang "Chờ tiếp nhận" / "Đã tiếp nhận"
 * gửi TRƯỚC thời điểm chạy sang "Hủy", lý do "Phiếu thử". Không xóa dòng, không gửi BOT.
 */
function huyPhieuThu() {
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return console.log('Không có phiếu');
  const v = sh.getRange(2, 1, last - 1, HEADERS.length).getValues(), now = new Date(), ds = [];
  v.forEach((r, i) => {
    if (!r[0] || ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) < 0 || !(r[1] instanceof Date) || r[1] >= now) return;
    sh.getRange(i + 2, C['Trạng thái'] + 1).setValue('Hủy');
    sh.getRange(i + 2, C['Lý do (hủy/sửa/không TH)'] + 1).setValue('Phiếu thử');
    log_(sh, i + 2, 'Hủy – phiếu thử (trước khi áp dụng chính thức)');
    ds.push(r[0] + '/' + cbTA_(r));
  });
  console.log('Đã hủy ' + ds.length + ' phiếu thử: ' + ds.join(', '));
}

/* ======================= 6. CHUYẾN BAY TỪ ACDM ======================= */
/**
 * Trả danh sách chuyến bay theo ngày + vị trí đỗ + loại (Đi/Đến) để người order chọn.
 * Nguồn 1: API ACDM (khi đã khai báo ACDM_URL trong Script Properties).
 * Nguồn 2: sheet LICH_BAY_ACDM (khi chưa có API, hoặc API lỗi) – dán/nhập lịch bay vào đây.
 */
function flights_(ngay, cau, loai) {
  const d = parseD_(ngay);
  const src = allFlights_(d), all = src.all, source = src.source, warn = src.warn;
  const want = loai === 'Đến' ? 'Đến' : 'Đi';
  const items = all.filter(f => f.loai === want && (!cau || standNo_(f.cau) === +cau))
    .sort((a, b) => String(a.gio).localeCompare(String(b.gio)))
    .map(f => { let ta = ''; try { ta = timTurnaround_(f.loai, f.cb, f.soDK, f.cau, d); } catch (e) { } return Object.assign({}, f, { ta }); });   // v26: kèm chuyến cặp Turnaround
  const cap = '';
  let thietBi = [], trangThaiTB = null;
  try { thietBi = equipmentDown_(cau); trangThaiTB = cau ? standStatus_(cau) : null; } catch (e) { console.error(e); }
  return { ok: true, source: source, warn: warn, capNhat: cap, total: all.filter(f => f.loai === want).length, items: items, thietBi: thietBi, trangThaiTB: trangThaiTB };
}

/** Toàn bộ chuyến bay T2 của 1 ngày từ nguồn đang dùng (sheet ACDM_PBB → API ACDM → sheet LICH_BAY_ACDM) */
function allFlights_(d, docMoi) {
  let all = [], source = 'ACDM', warn = '';
  if (P_('FLIGHT_SHEET_ID')) {                       // ƯU TIÊN: sheet ACDM_PBB (nhanh, không gọi API nội bộ)
    all = sheetFlights_(d, docMoi); source = 'Sheet ACDM_PBB';
  } else {
    if (P_('ACDM_URL')) {
      try { all = fetchAcdm_(d); }
      catch (e) { warn = 'Không kết nối được ACDM: ' + e.message; console.error(e); }
    }
    if (!P_('ACDM_URL') || warn) { all = sheetFlights_(d); source = 'Sheet ' + SHEET_FL; }
    if (!all.length) warn = (warn ? warn + ' · ' : '') + 'Chưa khai báo FLIGHT_SHEET_ID';
  }
  return { all: all, source: source, warn: warn };
}

function standNo_(v) { if (/^\s*[A-Z]*\s*12\s*B\s*$/i.test(String(v || ''))) return VT_12B; const m = String(v || '').match(/(\d+)/); return m ? +m[1] : -1; } // "S17", "B17", "17" → 17

/** Gọi API ACDM. URL có thể chứa {date} (yyyy-MM-dd) hoặc {dateVN} (dd/MM/yyyy). Header lấy từ ACDM_HEADERS (JSON). */
function fetchAcdm_(d) {
  const key = 'acdm_' + Utilities.formatDate(d, TZ, 'yyyyMMdd');
  const cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const url = P_('ACDM_URL').replace('{date}', Utilities.formatDate(d, TZ, 'yyyy-MM-dd')).replace('{dateVN}', Utilities.formatDate(d, TZ, 'dd/MM/yyyy'));
  const res = UrlFetchApp.fetch(url, { method: 'get', headers: acdmHeaders_(), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  const list = mapAcdm_(JSON.parse(res.getContentText()));
  try { cache.put(key, JSON.stringify(list), 180); } catch (e) { }   // lưu tạm 3 phút
  return list;
}

/**
 * ⚠️ CHUYỂN ĐỔI DỮ LIỆU ACDM → định dạng app.
 * Tên trường bên dưới là TẠM ĐOÁN – phải chỉnh theo tài liệu API ACDM thực tế của Cảng
 * (chạy hàm thuACDM để xem dữ liệu gốc, rồi sửa các dòng pick(...) cho đúng tên trường).
 * Mỗi chuyến trả về: { loai:'Đi'|'Đến', cb, route, gio:'HH:mm', cau, soDK, loaiTB, hang }
 */
function mapAcdm_(json) {
  const arr = Array.isArray(json) ? json : (json.data || json.items || json.flights || json.result || []);
  const pick = (o, keys) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return ''; };
  const hhmm = v => { const m = String(v || '').match(/(\d{2}):(\d{2})/); return m ? m[0] : ''; };
  return arr.map(o => {
    const dir = String(pick(o, ['direction', 'flightType', 'adFlag', 'type', 'arrDep'])).toUpperCase();
    const isArr = /^(A|ARR|ARRIVAL|ĐẾN|DEN)/.test(dir);
    return {
      loai: isArr ? 'Đến' : 'Đi',
      cb: String(pick(o, ['flightNo', 'flightNumber', 'callsign', 'flight', 'fltNo'])).replace(/\s/g, '').toUpperCase(),
      route: (r => r && r.indexOf('-') < 0 ? (isArr ? r + '-HAN' : 'HAN-' + r) : r)(String(pick(o, ['route', 'routing', isArr ? 'origin' : 'destination', isArr ? 'from' : 'to']))),
      gio: hhmm(pick(o, isArr ? ['eta', 'sta', 'eibt', 'sibt', 'scheduledTime'] : ['etd', 'std', 'eobt', 'sobt', 'scheduledTime'])),
      cau: String(pick(o, ['stand', 'standCode', 'parkingStand', 'gate', 'position'])),
      soDK: String(pick(o, ['registration', 'reg', 'acReg', 'aircraftRegistration'])),
      loaiTB: String(pick(o, ['aircraftType', 'acType', 'icaoType', 'type'])),
      hang: String(pick(o, ['airline', 'airlineCode', 'carrier', 'operator']))
    };
  }).filter(f => f.cb);
}

/** Chạy thử: xem dữ liệu gốc ACDM trả về (để chỉnh mapAcdm_) */
function thuACDM() {
  const url = P_('ACDM_URL').replace('{date}', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')).replace('{dateVN}', Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy'));
  const res = UrlFetchApp.fetch(url, { headers: acdmHeaders_(), muteHttpExceptions: true });
  console.log(res.getResponseCode() + '\n' + res.getContentText().slice(0, 3000));
  try { console.log('Sau chuyển đổi (5 chuyến đầu): ' + JSON.stringify(mapAcdm_(JSON.parse(res.getContentText())).slice(0, 5), null, 1)); } catch (e) { console.log(e); }
}

/**
 * Nhận lịch bay từ máy cầu nối (script PowerShell trong mạng nội bộ Cảng).
 * body: { action:'pushFlights', pushKey, date:'yyyy-MM-dd', raw: <JSON gốc từ API ACDM> }
 * → chuyển đổi bằng mapAcdm_ → ghi đè các dòng của ngày đó trong sheet LICH_BAY_ACDM.
 */
function pushFlights_(d) {
  if (!P_('PUSH_KEY') || d.pushKey !== P_('PUSH_KEY')) return { ok: false, error: 'Sai PUSH_KEY' };
  const day = parseD_(d.date), dayStr = fmtD_(day);
  const raw = typeof d.raw === 'string' ? JSON.parse(d.raw) : d.raw;
  const list = mapAcdm_(raw);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
    const sh = ss.getSheetByName(SHEET_FL) || (capNhatV3(), ss.getSheetByName(SHEET_FL));
    const last = sh.getLastRow();
    let keep = last > 1 ? sh.getRange(2, 1, last - 1, FL_HEADERS.length).getValues() : [];
    const cut = new Date(day.getTime() - 3 * 86400e3);                       // chỉ giữ lịch 3 ngày gần nhất
    keep = keep.filter(r => { const x = parseD_(String(r[0])); return String(r[0]) !== dayStr && x >= cut; });
    const rows = keep.concat(list.map(f => [dayStr, f.loai, f.cb, f.route, f.gio, f.cau, f.soDK, f.loaiTB, f.hang]));
    if (last > 1) sh.getRange(2, 1, last - 1, FL_HEADERS.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, FL_HEADERS.length).setNumberFormat('@').setValues(rows.map(r => r.map(String)));
    const now = Utilities.formatDate(new Date(), TZ, 'HH:mm dd/MM');
    PropertiesService.getScriptProperties().setProperty('ACDM_LAST_PUSH', now);
    CacheService.getScriptCache().remove('acdm_' + Utilities.formatDate(day, TZ, 'yyyyMMdd'));
    return { ok: true, date: dayStr, flights: list.length, sample: list.slice(0, 3), capNhat: now };
  } finally { lock.releaseLock(); }
}

/** Header xác thực ACDM: nhận dạng {"Tên":"Giá trị"} hoặc token trần (tự thêm "Bearer ") */
function acdmHeaders_() {
  const v = String(P_('ACDM_HEADERS') || '').trim();
  if (!v) return {};
  if (v.charAt(0) === '{') return JSON.parse(v);
  return { Authorization: /^(Bearer|Basic)\s/i.test(v) ? v : 'Bearer ' + v };
}

/**
 * Đọc lịch bay từ sheet ACDM có sẵn (FLIGHT_SHEET_ID, trang FLIGHT_SHEET_TAB – mặc định "ACDM_PBB").
 * Cột: A Ngày bay | B Đến/Đi | C Số hiệu | D Chặng | E REG | F Loại tàu | G Vị trí cầu | H Nhà ga | I AIBT | J AOBT | K Khóa | L TOBT
 * Chỉ lấy nhà ga T2. Nếu chưa khai báo FLIGHT_SHEET_ID → dùng sheet LICH_BAY_ACDM trong file Order.
 */
function sheetFlights_(d, docMoi) {                 // docMoi = true: bỏ bộ nhớ tạm 2 phút, đọc thẳng sheet
  const want = Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
  const key = 'fl2_' + want, cache = CacheService.getScriptCache(), hit = docMoi ? null : cache.get(key);
  if (hit) return JSON.parse(hit);
  let list = [];
  const fid = P_('FLIGHT_SHEET_ID');
  if (fid) {
    const sh = SpreadsheetApp.openById(fid).getSheetByName(P_('FLIGHT_SHEET_TAB') || 'ACDM_PBB');
    if (!sh) throw new Error('Không thấy trang ' + (P_('FLIGHT_SHEET_TAB') || 'ACDM_PBB') + ' trong sheet lịch bay');
    const ymd = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v).trim().slice(0, 10);
    const full = v => v instanceof Date ? Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm") : String(v || '').trim().replace(' ', 'T').slice(0, 16);
    list = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 12).getValues()
      .filter(r => ymd(r[0]) === want && r[2] && String(r[7]).trim().toUpperCase() === 'T2')
      .map(r => {
        const den = /đến|den|arr/i.test(r[1]);
        const t = den ? full(r[8]) : (full(r[11]) || full(r[9]));        // Đến: AIBT · Đi: TOBT (hoặc AOBT)
        const cb = String(r[2]).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        return { loai: den ? 'Đến' : 'Đi', cb: cb, route: String(r[3]).trim(), gio: t ? t.slice(11, 16) : '', gioFull: t,
                 cau: String(r[6]).trim(), soDK: String(r[4]).trim(), loaiTB: String(r[5]).trim(), hang: cb.slice(0, 2),
                 ngayBay: want, xong: full(den ? r[8] : r[9]) };         // xong = giờ thực tế: Đến AIBT · Đi AOBT (trống = chưa vào/rời bến)
      });
  } else {
    const sh = SpreadsheetApp.openById(P_('SHEET_ID')).getSheetByName(SHEET_FL);
    if (sh && sh.getLastRow() > 1) {
      const vn = fmtD_(d);
      list = sh.getRange(2, 1, sh.getLastRow() - 1, FL_HEADERS.length).getValues()
        .filter(r => fmtD_(r[0] instanceof Date ? r[0] : parseD_(r[0])) === vn && r[2])
        .map(r => ({ loai: /đến|den|arr/i.test(r[1]) ? 'Đến' : 'Đi', cb: String(r[2]).replace(/\s/g, '').toUpperCase(), route: String(r[3]),
          gio: r[4] instanceof Date ? Utilities.formatDate(r[4], TZ, 'HH:mm') : String(r[4]), cau: String(r[5]),
          soDK: String(r[6]), loaiTB: String(r[7]), hang: String(r[8] || String(r[2]).slice(0, 2)) }));
    }
  }
  try { cache.put(key, JSON.stringify(list), 120); } catch (e) { }   // lưu tạm 2 phút cho nhanh
  return list;
}

/**
 * Thiết bị phụ trợ đang DỪNG HOẠT ĐỘNG tại 1 cầu – đọc trang "BC HOẠT ĐỘNG KHAI THÁC NGÀY"
 * (file EQUIP_SHEET_ID, mặc định = FLIGHT_SHEET_ID; đổi trang bằng EQUIP_TAB). Dữ liệu từ dòng 5:
 * A STT | B Giờ BĐ | C Ngày BĐ | D Mã quản lý (HAN-KG-T2-GPU+27B) | E Tên TB | F Vị trí | G Nội dung | ...
 * | M Giờ HT | N Ngày HT | O TG dừng | P Trạng thái | Q Ghi chú
 * Chỉ lấy dòng có cột P = "Dừng hoạt động", thiết bị GPU / PCA / PWS tại nhà ga T2.
 */
function equipmentDown_(cau) {
  const all = equipmentAll_();
  return cau ? all.filter(x => x.cau === +cau) : all;
}

/**
 * Trạng thái dịch vụ tại 1 vị trí, đối chiếu danh mục thiết bị + thiết bị đang dừng.
 * Trả về { dien|khi|nuoc: { lock, down:[...], conLai:[ma], cap:[loại còn chọn được], msg } }
 */
function standStatus_(cau) {
  cau = +cau;
  const down = equipmentDown_(cau), out = {};
  ['dien', 'khi', 'nuoc'].forEach(svc => {
    const d = down.filter(x => x.svc === svc), dm = TB_DANH_MUC[svc], vt = pad2_(cau);
    const st = { lock: false, down: d, conLai: [], cap: null, msg: '' };
    if (dm) {
      const units = dm[cau] || [];
      const conLai = units.filter(u => !d.some(x => x.ma === u.ma || units.length === 1));
      st.conLai = conLai.map(u => u.ma);
      st.cap = svc === 'nuoc' ? null : (n => [1, 2, 4].filter(h => h <= n).map(h => DAU_CAP_[svc][h]))(conLai.reduce((a, u) => a + soDau_(u), 0));
      if (!units.length) { st.lock = true; st.msg = cau === VT_12B ? 'Vị trí 12B không có cầu hành khách – chỉ cấp NƯỚC (PWS); ' + TEN_TB[svc] + ' hãng gọi xe của PVMĐ.' : 'Vị trí ' + vt + ' không có ' + TEN_TB[svc] + ' cố định, hãng gọi xe của PVMĐ.'; }
      else if (!conLai.length) { st.lock = true; st.msg = d.map(x => x.ma.replace(' ', '')).join(', ') + ' hỏng, hãng gọi xe của PVMĐ.'; }
      else if (d.length) { st.msg = d.map(x => x.ma.replace(' ', '')).join(', ') + ' hỏng, cấp bằng ' + st.conLai.map(x => x.replace(' ', '')).join(', ') + '.'; }
    } else if (d.length) {                                   // PWS: chưa có danh mục → đoán theo đuôi A/B
      const side = d.map(x => (x.ma.match(/[AB]$/) || [''])[0]);
      st.lock = side.some(v => !v) || (side.indexOf('A') >= 0 && side.indexOf('B') >= 0);
      const khac = !st.lock ? d[0].ma.replace(/[AB]$/, side[0] === 'A' ? 'B' : 'A') : '';
      st.conLai = khac ? [khac] : [];
      st.msg = d.map(x => x.ma.replace(' ', '')).join(', ') + ' hỏng, ' + (st.lock ? 'hãng gọi xe của PVMĐ.' : 'cấp bằng ' + khac.replace(' ', '') + '.');
    }
    out[svc] = st;
  });
  return out;
}

function equipmentAll_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('tb_down');
  if (hit) return JSON.parse(hit);
  const fid = P_('EQUIP_SHEET_ID') || P_('FLIGHT_SHEET_ID');
  if (!fid) return [];
  const sh = SpreadsheetApp.openById(fid).getSheetByName(P_('EQUIP_TAB') || 'BC HOẠT ĐỘNG KHAI THÁC NGÀY');
  if (!sh || sh.getLastRow() < 5) return [];
  const MAP = { GPU: 'dien', PCA: 'khi', PWS: 'nuoc' };
  const fmt = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'dd/MM/yy') : String(v || '').trim();
  const fmtH = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : String(v || '').trim();
  const out = [];
  sh.getRange(5, 1, sh.getLastRow() - 4, 17).getValues().forEach(r => {
    if (String(r[15]).trim().toLowerCase() !== 'dừng hoạt động') return;
    const ma = String(r[3]).toUpperCase();
    if (ma.indexOf('-T1-') >= 0) return;                                       // bỏ nhà ga T1
    const m = ma.match(/(GPU|PCA|PWS)\s*\+?\s*0*(\d+)\s*([A-Z]*)/);
    if (!m) return;                                                            // VDGS, PBB... không thuộc dịch vụ order
    out.push({ svc: MAP[m[1]], ma: m[1] + ' ' + m[2].padStart(2, '0') + m[3], cau: +(String(r[5]).match(/\d+/) || [m[2]])[0],
               tu: (fmtH(r[1]) + ' ' + fmt(r[2])).trim(), noiDung: String(r[6]).replace(/\s+/g, ' ').trim().slice(0, 160) });
  });
  try { cache.put('tb_down', JSON.stringify(out), 120); } catch (e) { }
  return out;
}
function thuThietBi() {
  console.log('Thiết bị đang dừng: ' + JSON.stringify(equipmentAll_(), null, 1));
  [14, 18, 27, 2].forEach(c => console.log('Vị trí ' + c + ': ' + JSON.stringify(standStatus_(c))));
}

/** Dòng cảnh báo trong tin BOT khi 1 bên thiết bị (A/B) đang dừng */
function canhBaoTB_(r) {
  try {
    const st = standStatus_(r[C['Cầu']]), key = { dien: 'Điện', nuoc: 'Nước', khi: 'Khí' };
    return Object.keys(key).filter(k => r[C[key[k] + ' - loại']] && st[k].down.length && !st[k].lock)
      .map(k => '⚠️ ' + st[k].msg + ' (NV cầu bố trí)').join('\n');
  } catch (e) { return ''; }
}

/** Chạy thử: xem app đọc được bao nhiêu chuyến T2 hôm nay từ sheet ACDM */
function thuLichBay() {
  const list = sheetFlights_(new Date());
  console.log('Hôm nay: ' + list.length + ' chuyến T2 (Đi ' + list.filter(f => f.loai === 'Đi').length + ' / Đến ' + list.filter(f => f.loai === 'Đến').length + ')');
  console.log(JSON.stringify(list.slice(0, 5), null, 1));
}

/** CHẠY 1 LẦN sau khi dán Code.gs bản v3: thêm cột mới vào ORDER_DICH_VU + tạo sheet LICH_BAY_ACDM */
function capNhatV3() {
  const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
  const sh = getSheet_();
  const cur = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  HEADERS.forEach((h, i) => { if (cur[i] !== h) sh.getRange(1, i + 1).setValue(h); });
  sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#0b3d6e').setFontColor('#ffffff').setWrap(true);
  ['Điện - từ', 'Điện - đến', 'Nước - từ', 'Nước - đến', 'Khí - từ', 'Khí - đến'].forEach(h => sh.getRange(2, C[h] + 1, 5000, 1).setNumberFormat('@'));
  let fl = ss.getSheetByName(SHEET_FL);
  if (!fl) {
    fl = ss.insertSheet(SHEET_FL);
    fl.getRange(1, 1, 1, FL_HEADERS.length).setValues([FL_HEADERS]).setFontWeight('bold').setBackground('#0b3d6e').setFontColor('#ffffff');
    fl.setFrozenRows(1);
    fl.getRange('A:A').setNumberFormat('@'); fl.getRange('E:E').setNumberFormat('@');
    fl.getRange(2, 2, 2000, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Đi', 'Đến'], true).build());
  }
  console.log('Đã cập nhật v3: ' + HEADERS.length + ' cột; sheet ' + SHEET_FL + ' sẵn sàng.');
}

/* ======================= 7. ĐỐI KHỚP ERP ======================= */
/**
 * Nguyên tắc: ORDER = "gọi món", ERP = "hóa đơn" (bản ghi cấp thực tế do NV nhập).
 * ERP phải NẰM TRONG phạm vi ORDER: cùng dịch vụ, cùng loại, số phút không vượt order (+ sai số ERP_TOL_PHUT).
 *   Khớp                 – ERP đúng loại, ≤ số phút order (dùng ít hơn order vẫn khớp)
 *   Vượt phiếu           – ERP nhiều phút hơn order → cần hãng xác nhận phần vượt
 *   Khác loại            – ERP khác loại với order (VD order 90KVA, ERP 180KVA)
 *   Cấp không có phiếu   – ERP có, không có phiếu order hiệu lực → yêu cầu hãng gửi order bổ sung / xác nhận
 *   Phiếu đã đóng – ERP có – order Hủy/Không thực hiện/Báo ảo nhưng ERP vẫn ghi cấp
 *   Không sử dụng        – order có, ERP không có (ngày đã qua) → hãng không dùng hoặc ca quên nhập ERP
 * Order có bản ghi ERP → tự chuyển "Hoàn thành". Chạy mỗi giờ; ghi sheet DOI_KHOP_ERP + cột "ERP đối khớp".
 * ERP_PHU_TRO: A Ngày | B Ca | C Vị trí cầu | D Nhà ga | E Chuyến bay | F Hãng | G Dịch vụ | H Loại | I Bắt đầu | J Kết thúc
 *              | K Số phút | L Người thực hiện | M Hãng xác nhận | N TG cập nhật | O Cần kiểm tra | P Khóa
 */
/** v23i: tìm bản ghi ERP cùng ngày (hoặc ngày sau), cùng vị trí, cùng dịch vụ, giờ cấp chồng khung giờ phiếu ±60 phút – dùng khi số hiệu khác (chuyến đến/đi) */
function erpGhep_(erp, seen, r, k, t, ma, d, giu) {
  const cau = +r[C['Cầu']] === VT_12B ? '12B' : String(r[C['Cầu']]).replace(/^0+/, ''), ngay = fmtD_(d), H = 3600e3;
  const hang = normCb_(r[C['CB đi']] || r[C['CB đến']]).slice(0, 2);
  const g = khungGio_(r, d), tu = k !== 'nuoc' && r[C[t + ' - từ']] ? gioMs_(r[C[t + ' - từ']], d) : (g ? g.tu : null);
  const den = k !== 'nuoc' && r[C[t + ' - đến']] ? gioMs_(r[C[t + ' - đến']], d) : (g ? g.den : null);
  let a0 = tu, b0 = den;
  if ((a0 === null || b0 === null) && r[1] instanceof Date) { a0 = r[1].getTime(); b0 = a0 + 6 * H; }   // phiếu không có giờ cấp (VD chỉ nước): giờ gửi → +6 giờ
  if (a0 === null || b0 === null) return null;
  const d1 = new Date(d); d1.setDate(d1.getDate() + 1); const ngay2 = fmtD_(d1);
  const ms = (dd, hm) => { const m = String(hm).match(/(\d{1,2}):(\d{2})/); if (!m) return null; const x = parseD_(dd); x.setHours(+m[1], +m[2], 0, 0); return x.getTime(); };
  let best = null;
  Object.keys(erp).forEach(key => {
    const [dd, , mm] = key.split('|');
    if ((dd !== ngay && dd !== ngay2) || mm !== ma || seen[key] || (giu && giu[key])) return;
    const L = erp[key].filter(e => { const ec = String(e.cau).replace(/^0+/, '').toUpperCase(); return (ec === cau || (cau === '12B' && ec === '12')) && normCb_(e.cb).slice(0, 2) === hang; });   // v30: ERP có thể ghi 12B là 12   // cùng vị trí, cùng hãng
    if (!L.length || L.length !== erp[key].length) return;
    const a = ms(dd, L[0].bd); if (a === null) return;
    let b = ms(dd, L[L.length - 1].kt); if (b === null) b = a; if (b < a) b += 86400e3;
    if (b < a0 - H || a > b0 + H) return;                      // không chồng khung giờ phiếu ±60 phút
    const lech = Math.abs(a - a0);
    if (!best || lech < best.lech) best = { key, list: L, cb: L[0].cb, lech };
  });
  return best;
}

function doiKhopERP() {
  const N = +(P_('ERP_SO_NGAY') || 14), tol = +(P_('ERP_TOL_PHUT') || 10);
  const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - N + 1);
  const ad = ngayApDung_(); if (ad > from) from.setTime(ad.getTime());   // chỉ đối khớp từ ngày chính thức áp dụng app
  const homNay = new Date(); homNay.setHours(0, 0, 0, 0);
  const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = (d, cb, ma) => d + '|' + normCb_(cb) + '|' + ma;

  const erp = {}, ess = SpreadsheetApp.openById(P_('ERP_SHEET_ID') || P_('FLIGHT_SHEET_ID'));
  const esh = ess.getSheetByName(P_('ERP_TAB') || 'ERP_PHU_TRO');
  if (esh && esh.getLastRow() > 1) esh.getRange(2, 1, esh.getLastRow() - 1, 16).getValues().forEach(x => {
    const d = x[0] instanceof Date ? x[0] : parseD_(String(x[0]).trim());
    if (!(d >= from) || !x[4]) return;
    const k = key(fmtD_(d), x[4], String(x[6]).toUpperCase().trim());
    (erp[k] = erp[k] || []).push({ cau: x[2], loai: x[7], bd: hm_(x[8]), kt: hm_(x[9]), phut: +x[10] || 0, nguoi: x[11], hangXN: x[12], cb: String(x[4]).trim(), ngay: fmtD_(d) });
  });

  const sh = getSheet_(), last = sh.getLastRow();
  const v = last > 1 ? sh.getRange(2, 1, last - 1, HEADERS.length).getValues() : [];
  const rows = [], perOrder = {}, seen = {}, autoHT = [], ttERP = {};   // v23h: ttERP[i][k] = bản ghi ERP để ghi giờ thực tế
  // ưu tiên order hiệu lực khi cùng chuyến có nhiều phiếu (VD phiếu cũ đã hủy do sửa)
  const order = v.map((r, i) => ({ r, i })).filter(o => o.r[C['Ngày phục vụ']] instanceof Date && o.r[C['Ngày phục vụ']] >= from && o.r[0])
    .sort((a, b) => (ACTIVE.indexOf(a.r[C['Trạng thái']]) < 0) - (ACTIVE.indexOf(b.r[C['Trạng thái']]) < 0));
  const giu = {};                                        // v23i: ERP có phiếu đúng số hiệu → không ghép cho phiếu khác
  order.forEach(({ r }) => { if (ACTIVE.indexOf(r[C['Trạng thái']]) < 0) return; const cb0 = r[C['CB đi']] || r[C['CB đến']];
    SVC_LIST.forEach(([k0, t0, ma0]) => { if (r[C[t0 + ' - loại']]) giu[key(fmtD_(r[C['Ngày phục vụ']]), cb0, ma0)] = 1; }); });
  order.forEach(({ r, i }) => {
    const d = r[C['Ngày phục vụ']], st = r[C['Trạng thái']], cb = r[C['CB đi']] || r[C['CB đến']];
    let coERP = false;
    SVC_LIST.forEach(([k, t, ma]) => {
      const oL = r[C[t + ' - loại']];
      if (!oL) return;
      const kk = key(fmtD_(d), cb, ma);
      if (seen[kk] && st === 'Hủy') return;                 // phiếu cũ đã thay thế – bỏ qua
      let list = erp[kk] || [], ghep = '';
      const hieuLuc = ACTIVE.indexOf(st) >= 0;
      if (!list.length && hieuLuc) {                                  // v26: thử số hiệu chuyến cặp Turnaround (ERP ghi chuyến đi)
        const ta = String(r[C['Turnaround']] || '').match(/ĐẾN (\S+) → ĐI (\S+)/);
        if (ta) { const cb2 = normCb_(cb) === ta[1] ? ta[2] : ta[1], k2 = key(fmtD_(d), cb2, ma); if (erp[k2] && !seen[k2] && !giu[k2]) { list = erp[k2]; ghep = cb2 + ' – Turnaround'; seen[k2] = true; } }
      }
      if (!list.length && hieuLuc && !seen[kk]) {        // v23i: phiếu ghi số hiệu chuyến ĐẾN, ERP ghi chuyến ĐI → khớp theo ngày + vị trí + dịch vụ + giờ cấp
        const alt = erpGhep_(erp, seen, r, k, t, ma, d, giu);
        if (alt) { list = alt.list; ghep = alt.cb; seen[alt.key] = true; }
      }
      if (hieuLuc || list.length) seen[kk] = true;
      if (!hieuLuc && !list.length) return;                // phiếu đóng, không có ERP – không cần đối khớp
      const oP = +r[C[t + ' - phút']] || 0;
      const eP = list.reduce((a, e) => a + e.phut, 0);
      let kq, ct = '';
      if (!list.length) {
        kq = d < homNay ? 'Không sử dụng' : 'Chờ cấp';
        ct = d < homNay ? 'Có phiếu yêu cầu, ERP không có: hãng không dùng hoặc ca chưa nhập ERP' : '';
      } else if (!hieuLuc) {
        kq = 'Phiếu đã đóng – ERP có'; ct = 'Phiếu "' + st + '" nhưng ERP ghi cấp ' + list.map(e => e.loai + ' ' + e.bd + '–' + e.kt).join(', ');
      } else {
        coERP = true; (ttERP[i] = ttERP[i] || {})[k] = list;
        // 360KVA (vị trí 14 = GPU 14A + 14B, mỗi nhánh 180KVA): ERP ghi 1 dòng 360KVA hoặc 2 dòng 180KVA đều khớp
        // v17: phiếu ghi theo tổng (VD 180KVA = GPU 17A + 17B); ERP có thể ghi từng nhánh/đầu cấp (2 dòng 90KVA) → vẫn khớp
        const kDV = k === 'dien' || k === 'khi' ? k : '', HP = kDV ? headsOf_(kDV, oL) : 0;
        const hE = e => kDV ? headsOf_(kDV, String(e.loai).toUpperCase().replace(/\s/g, '')) : 0;
        const dongY = HP ? Object.keys(DAU_CAP_[kDV]).filter(h => +h <= HP).map(h => norm(DAU_CAP_[kDV][h])) : [norm(oL)];
        const oMax = HP ? oP * Math.max(1, ...list.map(e => hE(e) ? HP / hE(e) : 1)) : oP;
        const khacLoai = list.filter(e => dongY.indexOf(norm(e.loai)) < 0);
        if (khacLoai.length) { kq = 'Khác loại'; ct = 'Phiếu ' + oL + ' ≠ ERP ' + khacLoai.map(e => e.loai).join(', '); }
        else if (k !== 'nuoc' && oP && eP > oMax + tol) { kq = 'Vượt phiếu'; ct = 'ERP ' + eP + "' > phiếu " + oMax + "' (+" + (eP - oMax) + "') – cần hãng xác nhận phần vượt"; }
        else { kq = 'Khớp'; if (k !== 'nuoc' && oP && eP < oP - tol) ct = 'Dùng ít hơn phiếu (' + eP + "'/" + oP + "')"; }
        if (list.length > 1) ct = (ct ? ct + '; ' : '') + 'ERP ' + list.length + ' bản ghi';
        if (ghep) ct = (ct ? ct + '; ' : '') + 'khớp theo vị trí + giờ cấp (ERP ghi chuyến ' + ghep + ')';
      }
      rows.push([fmtD_(d), pad2_(r[C['Cầu']]), cb, ma, r[0], st,
        oL + (k !== 'nuoc' ? ' · ' + (r[C[t + ' - từ']] ? hm_(r[C[t + ' - từ']]) + '–' + hm_(r[C[t + ' - đến']]) + ' · ' : '') + oP + "'"
                           : (r[C['Nước - lượng']] ? ' · ' + r[C['Nước - lượng']] + ' ' + r[C['Nước - ĐV lượng']] : '')),
        list.length ? list.map(e => e.loai + ' · ' + e.bd + '–' + e.kt + (k !== 'nuoc' ? ' · ' + e.phut + "'" : '')).join(' + ') : '—',
        list.map(e => e.nguoi).join(', '), list.map(e => e.hangXN).join(', '), kq, ct]);
      (perOrder[i] = perOrder[i] || []).push(ma + ': ' + kq + (ct ? ' (' + ct + ')' : ''));
    });
    if (coERP && (st === 'Chờ tiếp nhận' || st === 'Đã tiếp nhận' || st === 'Cần rà soát')) autoHT.push(i);
  });
  Object.keys(erp).forEach(kk => {
    if (seen[kk]) return;
    const [d, cb, ma] = kk.split('|');
    erp[kk].forEach(e => rows.push([d, pad2_(e.cau), cb, ma, '', '', '—', e.loai + ' · ' + e.bd + '–' + e.kt + ' · ' + e.phut + "'", e.nguoi, e.hangXN,
      'Cấp không có phiếu', 'ERP ghi cấp nhưng không có phiếu yêu cầu: đề nghị hãng gửi phiếu bổ sung / xác nhận']));
  });
  rows.sort((a, b) => (parseD_(b[0]) - parseD_(a[0])) || String(a[2]).localeCompare(String(b[2])));

  const ss = SpreadsheetApp.openById(P_('SHEET_ID'));
  const out = ss.getSheetByName(SHEET_ERP) || ss.insertSheet(SHEET_ERP);
  out.clear();
  const H = ['Ngày', 'Vị trí', 'Chuyến bay', 'Dịch vụ', 'Mã phiếu YC', 'Trạng thái phiếu', 'PHIẾU YÊU CẦU (gọi món)', 'ERP (hóa đơn – thực tế cấp)',
             'Người nhập ERP', 'Hãng xác nhận (ERP)', 'Kết quả', 'Chi tiết'];
  out.getRange(1, 1, 1, H.length).setValues([H]).setFontWeight('bold').setBackground('#0b3d6e').setFontColor('#fff').setWrap(true);
  out.setFrozenRows(1);
  if (rows.length) {
    out.getRange(2, 1, rows.length, H.length).setValues(rows);
    const rng = out.getRange(2, 11, rows.length, 1);
    const rule = (t, c) => SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(t).setBackground(c).setRanges([rng]).build();
    out.setConditionalFormatRules([rule('Khớp', '#c8e6c9'), rule('Vượt', '#ffcdd2'), rule('Khác', '#ffcdd2'), rule('Cấp không', '#ffcdd2'),
      rule('Phiếu đã đóng', '#ffcdd2'), rule('Không sử dụng', '#fff9c4'), rule('Chờ', '#eeeeee')]);
  }
  out.getRange(rows.length + 3, 1).setValue('Cập nhật: ' + stamp_() + ' · ' + N + ' ngày gần nhất · nguyên tắc: ERP (hóa đơn) phải nằm trong phạm vi ORDER (gọi món) · sai số ' + tol + ' phút').setFontStyle('italic');
  Object.keys(perOrder).forEach(i => sh.getRange(+i + 2, C['ERP đối khớp'] + 1).setValue(perOrder[i].join(' | ')));
  const ttMoi = [];
  autoHT.forEach(i => {
    const r = v[i], row = i + 2, d = r[C['Ngày phục vụ']], o = {};
    Object.keys(ttERP[i] || {}).forEach(k => {                                   // v23h: giờ thực tế lấy từ ERP
      const t = SVC_LIST.find(x => x[0] === k)[1], L = ttERP[i][k];
      const loai = L.map(e => String(e.loai || '').trim()).filter(String).filter((x, j, a) => a.indexOf(x) === j).join(' + ');
      o['TT ' + t + ' - loại'] = loai || r[C[t + ' - loại']];
      if (k === 'nuoc') return;
      const bd = L.map(e => e.bd).filter(String).sort()[0], kt = L.map(e => e.kt).filter(String).sort().pop();
      if (bd) o['TT ' + t + ' - từ'] = fmtD_(d) + ' ' + bd;
      if (kt) { const d2 = new Date(d); if (bd && kt < bd) d2.setDate(d2.getDate() + 1); o['TT ' + t + ' - đến'] = fmtD_(d2) + ' ' + kt; }
      o['TT ' + t + ' - phút'] = L.reduce((a, e) => a + (+e.phut || 0), 0) || (bd && kt ? minutes_(bd, kt) : '');
    });
    const r2 = r.slice(); Object.keys(o).forEach(h => r2[C[h]] = o[h]);
    try { const lech = chenhLech_(r2); o['Chênh lệch phiếu/thực tế'] = lech.length ? lech.join(' | ') : 'Khớp'; } catch (e) { }
    o['Trạng thái'] = 'Hoàn thành';
    Object.keys(o).forEach(h => sh.getRange(row, C[h] + 1).setValue(o[h]));
    log_(sh, row, 'Tự hoàn thành theo ERP – giờ thực tế lấy từ ERP module 07');
    if (r[C['Trạng thái']] !== 'Cần rà soát' && !quaHan24_(r)) ttMoi.push(r[0] + '/' + cbTA_(r));   // v28m: phiếu cần rà soát tự hoàn thành im lặng
  });
  if (ttMoi.length) try {
    const m = new ZMsg_(); m.add('✅ TỰ HOÀN THÀNH THEO ERP: ' + ttMoi.length + ' phiếu', ['b']);
    m.line().add(ttMoi.slice(0, 25).join(', ') + (ttMoi.length > 25 ? ' (+' + (ttMoi.length - 25) + ' phiếu)' : ''));
    m.line().add('Giờ thực tế đã lấy từ bản ghi ERP module 07 – NV không cần bấm Hoàn thành các phiếu này.');
    sendNoiBo_(m);
  } catch (e) { console.error('Báo tự hoàn thành: ' + e); }
  const dem = t => rows.filter(x => String(x[10]).indexOf(t) === 0).length;
  const tk = { tong: rows.length, khop: dem('Khớp'), vuot: dem('Vượt phiếu'), khacLoai: dem('Khác loại'), khongOrder: dem('Cấp không có phiếu'),
               dongCoERP: dem('Phiếu đã đóng'), khongSuDung: dem('Không sử dụng'), tuHoanThanh: autoHT.length };
  tk.lech = tk.vuot + tk.khacLoai + tk.khongOrder + tk.dongCoERP;
  console.log(JSON.stringify(tk));
  try { dongBoNguoiYeuCau(); } catch (e) { console.error('Đồng bộ DS người yêu cầu: ' + e); }
  return tk;
}
function hm_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : (String(v).match(/\d{1,2}:\d{2}/) || [''])[0]; }

/** CHẠY 1 LẦN khi lên v4: thêm cột, danh sách trạng thái mới, sheet DS_HAN_CHE + DOI_KHOP_ERP, trigger đối khớp ERP mỗi giờ */
function capNhatV4() {
  capNhatV3();
  const ss = SpreadsheetApp.openById(P_('SHEET_ID')), sh = getSheet_();
  const col = C['Trạng thái'] + 1, rng = sh.getRange(2, col, 5000, 1);
  rng.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(TRANG_THAI, true).build());
  const rule = (t, c) => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(t).setBackground(c).setRanges([rng]).build();
  sh.setConditionalFormatRules([rule('Chờ tiếp nhận', '#fde3c8'), rule('Đã tiếp nhận', '#bbdefb'), rule('Hoàn thành', '#c8e6c9'),
    rule('Hủy', '#e0e0e0'), rule('Không thực hiện', '#d7ccc8'), rule('Báo ảo', '#ef9a9a')]);
  ['TT Điện - từ', 'TT Điện - đến', 'TT Khí - từ', 'TT Khí - đến'].forEach(h => sh.getRange(2, C[h] + 1, 5000, 1).setNumberFormat('@'));
  sh.getRange(2, C['Lịch sử'] + 1, 5000, 1).setWrap(true);
  if (!ss.getSheetByName(SHEET_BAN)) setupBan_(ss);
  if (!ss.getSheetByName(SHEET_ERP)) ss.insertSheet(SHEET_ERP);
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'doiKhopERP').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('doiKhopERP').timeBased().everyHours(1).create();
  doiKhopERP();
  console.log('Đã cập nhật v4: ' + HEADERS.length + ' cột, trạng thái mới, DS_HAN_CHE, DOI_KHOP_ERP (tự chạy mỗi giờ).');
}
function setupBan_(ss) {
  const b = ss.insertSheet(SHEET_BAN);
  b.getRange(1, 1, 1, BAN_HEADERS.length).setValues([BAN_HEADERS]).setFontWeight('bold').setBackground('#b71c1c').setFontColor('#fff');
  b.setFrozenRows(1); b.getRange('A:A').setNumberFormat('@'); b.getRange('D:E').setNumberFormat('@');
  return b;
}

/* ======================= TIỆN ÍCH ======================= */
function getSheet_() { const ss = SpreadsheetApp.openById(P_('SHEET_ID')); return ss.getSheetByName(SHEET_ORDER) || setupSheet_(ss); }
function findRow_(sh, fn) {
  const last = sh.getLastRow(); if (last < 2) return null;
  const from = Math.max(2, last - 1500), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (fn(v[i])) return { r: from + i, row: v[i] };
  return null;
}
function newOrderId_(sh, now) {
  const pre = 'CA' + Utilities.formatDate(now, TZ, 'yyMMdd') + '-';
  const last = sh.getLastRow(); let n = 0;
  if (last > 1) sh.getRange(Math.max(2, last - 400), 1, Math.min(400, last - 1), 1).getValues().flat()
    .forEach(id => { if (String(id).indexOf(pre) === 0) n = Math.max(n, +String(id).slice(pre.length)); });
  return pre + String(n + 1).padStart(3, '0');
}
function minutes_(a, b) { // "yyyy-MM-ddTHH:mm" (hoặc "HH:mm" bản cũ) → số phút
  if (!a || !b) return '';
  if (String(a).indexOf('T') > 0) return Math.round((new Date(b) - new Date(a)) / 60000);
  const t = s => +s.split(':')[0] * 60 + +s.split(':')[1];
  let m = t(b) - t(a); if (m < 0) m += 1440; return m;
}
function dt_(s) { // "2026-12-19T06:38" → "19/12/2026 06:38"
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] : String(s || '');
}
function parseD_(s) { // "yyyy-mm-dd" hoặc "dd/mm/yyyy" → Date
  if (s instanceof Date) return s;
  let m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return new Date(+m[1], m[2] - 1, +m[3]);
  m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (m) return new Date(+m[3], m[2] - 1, +m[1]);
  return new Date(s);
}
function fmtD_(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'dd/MM/yyyy') : String(d || ''); }
function columnLetter_(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }


/* ======================= 9. ACDM ĐỔI VỊ TRÍ ĐỖ → PHIẾU TỰ CHUYỂN THEO (v9) ======================= */
/**
 * Chạy 5 phút/lần (cài bằng caiDatDongBoViTri). Với phiếu "Chờ tiếp nhận" / "Đã tiếp nhận" của hôm qua–hôm nay–ngày mai:
 * tra chuyến bay trên ACDM (cùng số hiệu + Đi/Đến + ngày); nếu ACDM ghi vị trí đỗ khác vị trí trên phiếu:
 *  - vị trí mới là cầu T2 → phiếu TỰ CHUYỂN sang vị trí mới, chọn lại thiết bị GPU/PCA tại vị trí mới, ghi lịch sử,
 *    báo CA2A (kèm link tiếp nhận nếu phiếu chưa tiếp nhận) và báo nhóm hãng (không kèm link nội bộ);
 *  - vị trí mới không có cầu (vị trí xa / T1) → GIỮ phiếu, báo 1 lần để Trực Đội liên hệ hãng xử lý.
 * v11 (24/12/2026): TRƯỚC KHI hủy phiếu phải KIỂM TRA LẠI trên ACDM (kiemTraViTri_):
 *  - tìm đúng chuyến theo GIỜ PHỤC VỤ trên phiếu (xét cả ngày bay hôm trước / hôm sau), bỏ chuyến đã rời bến trước khi gửi phiếu;
 *  - đọc lại dữ liệu ACDM mới nhất và kiểm tra vị trí mới có tàu khác đang chiếm không;
 *  - không đúng / vị trí mới đang có tàu → GIỮ NGUYÊN phiếu, báo "PHIẾU BÁO ẢO" / "CHƯA XÁC MINH" 1 lần cho CA2A (không báo nhóm hãng).
 *  Lưu ý: đây KHÔNG phải trạng thái "Báo ảo" của phiếu – không tính lỗi cho thẻ người yêu cầu.
 */

const GIO_KHOP_TOI_DA = 8;   // giờ: chuyến bay lệch giờ phục vụ trên phiếu quá mức này thì không coi là chuyến của phiếu

/** Ô thời gian ("dd/MM/yyyy HH:mm", "yyyy-MM-ddTHH:mm", "HH:mm" hoặc Date) → mili giây; null nếu không đọc được */
function gioMs_(v, ngay) {
  const goc = parseD_(fmtD_(ngay)).getTime(), gan = t => Math.abs(t - goc) <= 3 * 86400e3;
  if (v instanceof Date) {
    if (gan(v.getTime())) return v.getTime();
    const x = new Date(v.getFullYear(), v.getDate() - 1, v.getMonth() + 1, v.getHours(), v.getMinutes());   // Sheet tự đảo ngày/tháng
    return gan(x.getTime()) ? x.getTime() : null;
  }
  let m = String(v || '').match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2})/);
  if (m) return new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]).getTime();
  m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  m = String(v || '').match(/^(\d{1,2}):(\d{2})/);
  return m ? goc + (+m[1] * 60 + +m[2]) * 60e3 : null;
}

/** Khung giờ phục vụ của phiếu: { tu, den } (mili giây) hoặc null */
function khungGio_(r, ngay) {
  const tu = [], den = [];
  SVC_LIST.forEach(([k, t]) => {
    if (!r[C[t + ' - loại']]) return;
    const a = gioMs_(r[C[t + ' - từ']], ngay), b = gioMs_(r[C[t + ' - đến']], ngay);
    if (a !== null) tu.push(a); if (b !== null) den.push(b);
  });
  if (!tu.length && !den.length) return null;
  const x = tu.length ? Math.min.apply(null, tu) : Math.min.apply(null, den), y = den.length ? Math.max.apply(null, den) : Math.max.apply(null, tu);
  return { tu: x, den: Math.max(x, y) };
}

/** Tìm ĐÚNG chuyến bay của phiếu trên ACDM. lay(ngày) → danh sách chuyến. Trả { f } hoặc { lyDo } */
function timChuyenPhieu_(r, loai, cb, ngay, lay) {
  const g = khungGio_(r, ngay), gui = r[1] instanceof Date ? r[1].getTime() : null;
  let ds = [];
  [-1, 0, 1].forEach(k => {
    const d = new Date(ngay.getFullYear(), ngay.getMonth(), ngay.getDate() + k);
    lay(d).forEach(f => { if (f.loai === loai && f.cb === cb) ds.push({ f: f, d: d.getTime(), t: f.gioFull ? gioMs_(f.gioFull, d) : null, x: f.xong ? gioMs_(f.xong, d) : null }); });
  });
  if (loai === 'Đi') ds = ds.filter(o => !(o.x !== null && gui !== null && o.x < gui));        // đã rời bến trước khi gửi phiếu → không phải chuyến này
  if (!ds.length) return { lyDo: 'không thấy chuyến ' + cb + ' chưa khai thác trên ACDM' };
  if (!g) {                                                                                     // phiếu không có giờ → dùng ngày bay ghi trên phiếu
    const cung = ds.filter(o => o.d === ngay.getTime());
    if (cung.length === 1) return { f: cung[0].f };
    const gan = gui === null ? [] : ds.filter(o => o.t !== null && Math.abs(o.t - gui) <= GIO_KHOP_TOI_DA * 3600e3).sort((a, b) => Math.abs(a.t - gui) - Math.abs(b.t - gui));
    return gan.length ? { f: gan[0].f } : { lyDo: 'phiếu không ghi giờ, không xác định được chuyến' };   // không có → chuyến gần giờ gửi phiếu nhất
  }
  const moc = loai === 'Đi' ? g.den : g.tu, max = GIO_KHOP_TOI_DA * 3600e3;                     // Đi: so TOBT với giờ kết thúc; Đến: so AIBT với giờ bắt đầu
  const coGio = ds.filter(o => o.t !== null && Math.abs(o.t - moc) <= max).sort((a, b) => Math.abs(a.t - moc) - Math.abs(b.t - moc));
  if (coGio.length) return { f: coGio[0].f };
  const chua = ds.filter(o => o.t === null), ngayMoc = parseD_(fmtD_(new Date(moc))).getTime(); // chuyến đến chưa có AIBT: theo ngày của giờ phục vụ
  const dung = chua.filter(o => o.d === ngayMoc);
  if (dung.length !== 1) return { lyDo: 'không có chuyến ' + cb + ' khớp giờ phục vụ trên phiếu' };
  const phutNgay = (moc - ngayMoc) / 60e3, ke = chua.filter(o => o !== dung[0] && standNo_(o.f.cau) !== standNo_(dung[0].f.cau) &&
    ((phutNgay < 180 && o.d < ngayMoc) || (phutNgay > 1260 && o.d > ngayMoc)));                 // sát 0h mà ngày kề cũng có chuyến chưa vào bến, khác vị trí
  return ke.length ? { lyDo: 'giờ phục vụ sát 0h, có 2 chuyến ' + cb + ' chưa vào bến' } : { f: dung[0].f };
}

/**
 * Vị trí mới có trống tàu không? Chỉ xét tàu KHÁC chưa rời bến, TOBT không quá 3 giờ trước (tránh chuyến ACDM quên ghi AOBT).
 * { x, dang:true }  tàu đang đỗ (lần vào bến gần nhất của tàu là tại vị trí đó, chưa có AOBT sau đó)
 * { x, dang:false } chưa thấy tàu vào bến nhưng lịch rời bến nằm trong khung phục vụ của phiếu
 */
function tauChiem_(f, r, ngay, lay) {
  const g = khungGio_(r, ngay), vt = s => String(s || '').trim().toUpperCase().replace(/^0+/, ''), now = Date.now();
  const tai = [], den = {}, roi = {}; let lich = null;
  [-1, 0, 1].forEach(k => {
    const d = new Date(ngay.getFullYear(), ngay.getMonth(), ngay.getDate() + k);
    lay(d).forEach(x => {
      if (!x.soDK || x.soDK === f.soDK || x.cb === f.cb) return;
      const h = x.xong ? gioMs_(x.xong, d) : null;
      if (x.loai === 'Đến') { if (h !== null && h > (den[x.soDK] || { h: 0 }).h) den[x.soDK] = { h: h, cau: vt(x.cau) }; return; }   // lần vào bến gần nhất
      if (h !== null) { roi[x.soDK] = Math.max(roi[x.soDK] || 0, h); return; }                                                    // lần rời bến gần nhất
      if (vt(x.cau) !== vt(f.cau)) return;
      const t = x.gioFull ? gioMs_(x.gioFull, d) : null;
      if (t !== null && t > now - 3 * 3600e3) tai.push({ x: x, t: t });
    });
  });
  tai.sort((a, b) => a.t - b.t);
  const dang = tai.find(o => { const v = den[o.x.soDK]; return v && v.cau === vt(f.cau) && v.h > (roi[o.x.soDK] || 0); });   // đã vào bến này và chưa rời đi
  if (dang) return { x: dang.x, dang: true };
  if (g) lich = tai.find(o => o.t > g.tu + 15 * 60e3 && o.t < g.den + 30 * 60e3);
  return lich ? { x: lich.x, dang: false } : null;
}

/**
 * KIỂM TRA LẠI VỊ TRÍ TRÊN ACDM trước khi hủy / chuyển phiếu. Trả về:
 *  { kq:'giu' }              vị trí phiếu đúng, không có gì để báo
 *  { kq:'doi', f }           ACDM đổi thật (đã đọc lại dữ liệu mới nhất)
 *  { kq:'ao', sai, lyDo }    báo ảo: chuyến của phiếu vẫn ở vị trí cũ, hoặc vị trí mới đang có tàu khác
 *  { kq:'nghi', sai, lyDo }  chưa xác minh được → giữ phiếu, Trực Đội kiểm tra
 */
function kiemTraViTri_(r, loai, cb, ngay, lay, layMoi) {
  const cu = +r[C['Cầu']], khac = f => f && standNo_(f.cau) >= 0 && standNo_(f.cau) !== cu;
  const tho = lay(ngay).find(x => x.loai === loai && x.cb === cb), k1 = timChuyenPhieu_(r, loai, cb, ngay, lay);
  if (!khac(tho) && !khac(k1.f)) return { kq: 'giu' };
  const k2 = timChuyenPhieu_(r, loai, cb, ngay, layMoi), sai = khac(k1.f) ? k1.f : tho;          // đọc lại ACDM lần 2
  if (!k2.f) return { kq: 'nghi', sai: sai, lyDo: k2.lyDo };
  const f = k2.f, mo = x => x.cb + ' ngày bay ' + String(x.ngayBay || '').split('-').reverse().join('/') + (x.soDK ? ' (' + x.soDK + ')' : '');
  if (standNo_(f.cau) < 0) return { kq: 'nghi', sai: sai, lyDo: 'ACDM chưa có vị trí đỗ của ' + mo(f) };
  if (!khac(f)) return { kq: 'ao', f: f, sai: sai, lyDo: 'ACDM: ' + mo(f) + ' vẫn ở vị trí ' + pad2_(cu) +
    (sai.ngayBay && sai.ngayBay !== f.ngayBay ? '; vị trí ' + sai.cau + ' là của chuyến ' + mo(sai) + (sai.xong ? ', ' + (loai === 'Đi' ? 'đã rời bến ' : 'đã vào bến ') + sai.xong.slice(11, 16) : '') : '') };
  const ch = tauChiem_(f, r, ngay, layMoi);
  if (ch) return { kq: ch.dang ? 'ao' : 'nghi', sai: f, chiem: true, lyDo: 'vị trí ' + f.cau + (ch.dang ? ' đang có tàu ' : ' trên ACDM có lịch của ') + ch.x.cb + ' (' + ch.x.soDK + (ch.x.gio ? ', TOBT ' + ch.x.gio : '') + ')' };
  return { kq: 'doi', f: f };
}

/** Tin báo CA2A: tin đổi vị trí không đúng / chưa xác minh – phiếu giữ nguyên */
function msgBaoAo_(r, cb, cu, x) {
  const m = new ZMsg_(), B = ['b'], ao = x.kq === 'ao';
  m.add((ao ? '🚫 PHIẾU BÁO ẢO' : '❓ CHƯA XÁC MINH ĐỔI VỊ TRÍ') + ' · ' + cb + ' · ' + pad2_(cu) + ' → ' + x.sai.cau, ['b', DO]);
  m.line().add('Phiếu ' + r[0] + ' GIỮ NGUYÊN tại vị trí ' + pad2_(cu) + ' (' + r[C['Trạng thái']] + ')', B);
  m.line().add('Lý do: ' + x.lyDo);
  m.line().add(ao && !x.chiem ? '👉 Tiếp tục phục vụ tại vị trí ' + pad2_(cu) + ', không cần thao tác.' : '👉 Trực Đội kiểm tra lại vị trí đỗ trên ACDM trước khi phục vụ.', B);
  if (x.chiem) m.line().add('Hệ thống kiểm tra lại mỗi 5 phút: vị trí ' + x.sai.cau + ' trống và ACDM vẫn ghi ' + x.sai.cau + ' thì phiếu tự chuyển.');
  return m;
}

function caiDatDongBoViTri() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dongBoViTriACDM').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dongBoViTriACDM').timeBased().everyMinutes(5).create();
  dongBoViTriACDM();
  console.log('Đã cài: cứ 5 phút đối chiếu vị trí đỗ phiếu với ACDM.');
}

/** Chọn lại thiết bị 1 dịch vụ tại vị trí mới: giữ số lượng & công suất cũ nếu được */
function remapTB_(k, loaiCu, tbCu, cauMoi) {
  const st = standStatus_(cauMoi)[k];
  if (st.lock) return { loai: '', tb: '', bo: true, note: st.msg };   // v23i: vị trí mới không có / hỏng hết thiết bị → bỏ dịch vụ khỏi phiếu mới
  if (k === 'nuoc') return { loai: loaiCu, tb: '', note: '' };
  const cu = String(tbCu || '').split(/\s*,\s*/).filter(String).map(tachTB_);
  const nhanh = cu.map(t => (t.ma.match(/[AB]$/) || [''])[0]).filter(String);
  const nh = u => nhanh.indexOf((u.ma.match(/[AB]$/) || [''])[0]) >= 0 ? 1 : 0;           // giữ nhánh A/B như phiếu gốc
  const avail = (TB_DANH_MUC[k][+cauMoi] || []).filter(u => st.conLai.indexOf(u.ma) >= 0).sort((a, b) => nh(b) - nh(a));
  const tong = avail.reduce((a, u) => a + soDau_(u), 0);
  let can = headsOf_(k, loaiCu) || 1, note = '';
  if (can > tong) { const moi = [4, 2, 1].find(h => h <= tong); note = 'đổi công suất ' + loaiCu + ' → ' + DAU_CAP_[k][moi] + ' (vị trí mới chỉ có ' + tong + ' ' + dauCap_(k) + ')'; can = moi; }
  if (st.msg) note = (note ? note + '; ' : '') + st.msg;
  let con = can; const chuan = [];
  avail.forEach(u => { if (con <= 0) return; const n = Math.min(soDau_(u), con); con -= n; chuan.push(tbStr_(k, u, n)); });
  return { loai: DAU_CAP_[k][can], tb: chuan.join(', '), note: note };
}

function dongBoViTriACDM() {
  const sh = getSheet_(), last = sh.getLastRow();
  if (last < 2) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const v = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
    const today = parseD_(fmtD_(new Date())), dayMs = 86400e3, flCache = {};
    const flOf = d => { const key = fmtD_(d); if (!flCache[key]) { try { flCache[key] = allFlights_(d).all; } catch (e) { console.error(e); flCache[key] = []; } } return flCache[key]; };
    const moiCache = {}, flMoi = d => { const key = fmtD_(d); if (!moiCache[key]) moiCache[key] = allFlights_(d, true).all; return moiCache[key]; };   // đọc lại, bỏ bộ nhớ tạm
    let doi = 0;
    v.forEach((r, i) => {
      if (['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) < 0) return;
      const ngay = r[C['Ngày phục vụ']] instanceof Date ? r[C['Ngày phục vụ']] : parseD_(String(r[C['Ngày phục vụ']]));
      if (!ngay || isNaN(ngay) || Math.abs(parseD_(fmtD_(ngay)) - today) > dayMs) return;
      const loai = r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi');
      const cb = String(loai === 'Đến' ? r[C['CB đến']] : r[C['CB đi']]).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!cb) return;
      const cu = +r[C['Cầu']], row = i + 2, gio = Utilities.formatDate(new Date(), TZ, 'HH:mm');
      let kt; try { kt = kiemTraViTri_(r, loai, cb, parseD_(fmtD_(ngay)), flOf, flMoi); } catch (e) { console.error('Kiểm tra vị trí ' + r[0] + ': ' + e); return; }   // lỗi đọc ACDM → giữ phiếu
      if (kt.kq === 'giu') return;
      if (kt.kq !== 'doi') {                                             // v11: báo ảo / chưa xác minh → GIỮ phiếu, báo 1 lần
        const dau = (kt.kq === 'ao' ? 'PHIẾU BÁO ẢO ' : 'CHƯA XÁC MINH ') + pad2_(cu) + ' → ' + kt.sai.cau;
        if (String(r[C['Lịch sử']]).indexOf(dau) >= 0) return;
        log_(sh, row, dau + ' – giữ phiếu: ' + kt.lyDo);
        sendNoiBo_(msgBaoAo_(r, cb, cu, kt));
        return;
      }
      const f = kt.f, moi = standNo_(f.cau);
      if (CAU_T2.indexOf(moi) < 0) {                                     // ra vị trí không có cầu → giữ phiếu, báo 1 lần
        const ghi = 'Ngoài cầu ' + f.cau;
        if (String(r[C['ACDM đổi vị trí']]).indexOf(ghi) >= 0) return;
        sh.getRange(row, C['ACDM đổi vị trí'] + 1).setValue(ghi + ' lúc ' + gio);
        log_(sh, row, 'ACDM: chuyến ' + cb + ' chuyển ra vị trí ' + f.cau + ' (không có cầu) – giữ phiếu, chờ Trực Đội xử lý');
        sendNoiBo_(msgDoiViTri_(r, cu, f.cau, null, true));
        if (r[C['Trạng thái']] === 'Đã tiếp nhận') guiCA2_(msgCA2_(r, '🔀 ACDM ĐỔI VỊ TRÍ – PHIẾU', [['Vị trí mới ' + f.cau + ' không có cầu hành khách', ['b']], ['⚠️ Phiếu giữ nguyên, chờ Trực Đội xử lý – NV ' + (r[C['NV được phân công']] || '') + ' tạm dừng', ['b']]], false));
        notifyHang_('⚠️ Chuyến ' + cb + ' (' + fmtD_(ngay) + ') được ACDM chuyển từ vị trí ' + pad2_(cu) + ' ra vị trí ' + f.cau + ' (không có cầu hành khách). Phiếu ' + r[0] + ' chưa thực hiện được – Đội Cầu hành khách sẽ liên hệ đại diện hãng.');
        doi++; return;
      }
      const thay = {};
      SVC_LIST.forEach(([k, t]) => { if (r[C[t + ' - loại']]) thay[k] = remapTB_(k, r[C[t + ' - loại']], k !== 'nuoc' ? r[C[t + ' - thiết bị']] : '', moi); });
      const boDV = Object.keys(thay).filter(k => thay[k].bo), conDV = Object.keys(thay).filter(k => !thay[k].bo);
      const dvTxt = k => TEN_TB[k] + ' ' + r[C[SVC_LIST.find(x => x[0] === k)[1] + ' - loại']];
      if (boDV.length && !conDV.length) {                                // v23i: vị trí mới không cấp được dịch vụ nào → KHÔNG THỰC HIỆN, không tạo phiếu mới
        const lyDo = 'Tự động – ACDM đổi vị trí ' + pad2_(cu) + ' → ' + pad2_(moi) + ': ' + boDV.map(k => thay[k].note).join(' ');
        sh.getRange(row, C['Trạng thái'] + 1).setValue('Không thực hiện');
        sh.getRange(row, C['Lý do (hủy/sửa/không TH)'] + 1).setValue(lyDo);
        sh.getRange(row, C['ACDM đổi vị trí'] + 1).setValue(pad2_(cu) + ' → ' + pad2_(moi) + ' lúc ' + gio + ' (không có thiết bị)');
        log_(sh, row, 'Không thực hiện – ' + lyDo);
        const m = new ZMsg_();
        m.add('🔀 ACDM ĐỔI VỊ TRÍ ĐỖ ' + pad2_(cu) + ' → ' + pad2_(moi) + ' · ' + cb + ' (' + fmtD_(ngay) + ')', ['b', DO]);
        m.line().add('⛔ Phiếu ' + r[0] + ' (' + boDV.map(dvTxt).join(', ') + ') chuyển KHÔNG THỰC HIỆN', ['b']);
        boDV.forEach(k => m.line().add('• ' + thay[k].note));
        if (r[C['NV được phân công']] || r[C['NV tiếp nhận']]) m.line().add('⚠️ Phiếu đã tiếp nhận (' + (r[C['NV được phân công']] || r[C['NV tiếp nhận']]) + ') – dừng chuẩn bị, không cấp.', ['b']);
        sendNoiBo_(m);
        if (r[C['Trạng thái']] === 'Đã tiếp nhận') guiCA2_(msgCA2_(r, '⛔ KHÔNG THỰC HIỆN (ACDM ĐỔI VỊ TRÍ ' + pad2_(cu) + ' → ' + pad2_(moi) + ') – PHIẾU', boDV.map(k => ['• ' + thay[k].note]).concat([['👷 NV ' + (r[C['NV được phân công']] || '') + ' dừng chuẩn bị, không cấp', ['b']]]), false));
        notifyHang_('🔀 Chuyến ' + cb + ' (' + fmtD_(ngay) + ') đổi vị trí đỗ ' + pad2_(cu) + ' → ' + pad2_(moi) + ' theo ACDM. ' +
          boDV.map(k => thay[k].note).join(' ') + ' Phiếu ' + r[0] + ' (' + boDV.map(dvTxt).join(', ') + ') chuyển KHÔNG THỰC HIỆN.');
        doi++; return;
      }
      // v10: HỦY phiếu cũ, TẠO phiếu mới (mã mới, Chờ tiếp nhận) tại vị trí mới – người yêu cầu không phải thao tác
      const now = new Date(), newId = newOrderId_(sh, now), nr = r.slice();
      nr[0] = newId; nr[1] = now; nr[C['Cầu']] = pad2_(moi);
      SVC_LIST.forEach(([k, t]) => { if (!thay[k]) return; nr[C[t + ' - loại']] = thay[k].loai; if (k !== 'nuoc') nr[C[t + ' - thiết bị']] = thay[k].tb;
        if (thay[k].bo) [' - từ', ' - đến', ' - phút', ' - thiết bị', ' - lượng', ' - ĐV lượng'].forEach(h => { if (C[t + h] !== undefined) nr[C[t + h]] = ''; }); });   // v23i: dịch vụ bị bỏ – xóa cả giờ cấp
      HEADERS.forEach((h, c) => { if (/^TT /.test(h)) nr[c] = ''; });
      ['NV tiếp nhận', 'Thời gian tiếp nhận', 'NV được phân công', 'Thời gian phân công', 'Chênh lệch phiếu/thực tế', 'ERP đối khớp'].forEach(h => nr[C[h]] = '');
      nr[C['Trạng thái']] = 'Chờ tiếp nhận';
      nr[C['Thay thế cho']] = r[0];
      nr[C['Lý do (hủy/sửa/không TH)']] = 'ACDM đổi vị trí ' + pad2_(cu) + ' → ' + pad2_(moi);
      nr[C['Client ID']] = String(r[C['Client ID']]).split('~')[0] + '~' + now.getTime().toString(36);   // vẫn hiện trong "Phiếu của tôi" của người gửi
      nr[C['ACDM đổi vị trí']] = pad2_(cu) + ' → ' + pad2_(moi) + ' lúc ' + gio + ' (thay ' + r[0] + ')';
      nr[C['Lịch sử']] = stamp_() + ' Tạo tự động – ACDM đổi vị trí ' + pad2_(cu) + ' → ' + pad2_(moi) + ', thay phiếu ' + r[0] +
        Object.keys(thay).map(k => thay[k].note ? ' · ' + TEN_TB[k] + ': ' + thay[k].note : '').join('');
      sh.getRange(row, C['Trạng thái'] + 1).setValue('Hủy');
      sh.getRange(row, C['Lý do (hủy/sửa/không TH)'] + 1).setValue('Tự hủy – ACDM đổi vị trí ' + pad2_(cu) + ' → ' + pad2_(moi) + ', thay bằng ' + newId);
      sh.getRange(row, C['ACDM đổi vị trí'] + 1).setValue(pad2_(cu) + ' → ' + pad2_(moi) + ' lúc ' + gio + ' (thay bằng ' + newId + ')');
      log_(sh, row, 'Tự HỦY – ACDM đổi vị trí ' + pad2_(cu) + ' → ' + pad2_(moi) + ', phiếu mới ' + newId);
      sh.appendRow(nr);
      datTuTN_(nr);                                                               // v29: phiếu mới ở vị trí mới – NV vị trí mới theo lịch trực
      sendNoiBo_(msgOrder_(nr, null, '', false, m => {
        m.add('🔀 ACDM ĐỔI VỊ TRÍ ĐỖ ' + pad2_(cu) + ' → ' + pad2_(moi) + ' · ' + cb, ['b', DO]);
        m.line().add('❌ Phiếu ' + r[0] + ' (vị trí ' + pad2_(cu) + ', ' + r[C['Trạng thái']] + ') đã TỰ HỦY', ['b']);
        if (r[C['NV được phân công']] || r[C['NV tiếp nhận']]) m.line().add('⚠️ Phiếu cũ đã tiếp nhận: ' + [r[C['NV tiếp nhận']], r[C['NV được phân công']] ? 'phân công ' + r[C['NV được phân công']] : ''].filter(String).join(' · ') + ' – Trực Đội tiếp nhận lại phiếu mới', ['b']);
        Object.keys(thay).forEach(k => { if (thay[k].note) m.line().add('⚠️ ' + TEN_TB[k] + (thay[k].bo ? ' (' + r[C[SVC_LIST.find(x => x[0] === k)[1] + ' - loại']] + ') BỎ KHỎI PHIẾU MỚI' : '') + ': ' + thay[k].note, ['b']); });
        m.line().add('✅ Phiếu mới tự tạo:', ['b']).line();
      }));
      if (r[C['Trạng thái']] === 'Đã tiếp nhận') guiCA2_(msgCA2_(r, '🔀 ACDM ĐỔI VỊ TRÍ ' + pad2_(cu) + ' → ' + pad2_(moi) + ' – HỦY PHIẾU', [['⚠️ Phiếu này TỰ HỦY, thay bằng phiếu ' + newId + ' tại vị trí ' + pad2_(moi), ['b', DO]],
        ['👷 NV ' + (r[C['NV được phân công']] || '') + ' KHÔNG cấp tại vị trí ' + pad2_(cu) + ' – chờ Trực Đội phân công lại', ['b']]], false));
      const ghiChuHang = Object.keys(thay).filter(k => thay[k].note && !thay[k].bo).map(k => TEN_TB[k] + ': ' + thay[k].note).join('; ');
      notifyHang_('🔀 Chuyến ' + cb + ' (' + fmtD_(ngay) + ') đổi vị trí đỗ ' + pad2_(cu) + ' → ' + pad2_(moi) + ' theo ACDM. Phiếu ' + r[0] +
        ' đã TỰ HỦY; phiếu mới ' + newId + ' tự tạo tại vị trí ' + pad2_(moi) + (boDV.length ? ' với ' + conDV.map(k => TEN_TB[k]).join(', ') + '; ' + boDV.map(dvTxt).join(', ') + ' KHÔNG cấp được tại vị trí mới (' + boDV.map(k => thay[k].note.replace(/\.$/, '')).join('; ') + ')' : ' (giữ nguyên dịch vụ, thời gian)') + (ghiChuHang ? '. Lưu ý: ' + ghiChuHang : '') + '. Hãng không cần thao tác với phiếu mới.', newId);
      doi++;
    });
    if (doi) console.log('ACDM đổi vị trí: ' + doi + ' phiếu');
  } finally { lock.releaseLock(); }
  try { hangDoi_(); } catch (e) { console.error('Hàng đợi phiếu báo sớm: ' + e); }
  try { nhacXacNhan_(); } catch (e) { console.error(e); }
  try { kiemTraLo_(); } catch (e) { console.error('Kiểm tra lô phiếu: ' + e); }
  try { if (Date.now() - +(P_('RS24_LAST') || 0) > 3600e3) { PropertiesService.getScriptProperties().setProperty('RS24_LAST', String(Date.now())); chuyenCanRaSoat_(new Date()); } } catch (e) { console.error('Cần rà soát: ' + e); }   // v28m: mỗi giờ
  try { giaoCa_(); } catch (e) { console.error('Giao ca: ' + e); }
  try { boSungTA_(); } catch (e) { console.error('Turnaround: ' + e); }
  try { thuPhanLai_(); } catch (e) { console.error('Thử phân lại: ' + e); }
  try { xuLyTuTN_(); } catch (e) { console.error('Tự tiếp nhận: ' + e); }
  try { nhacLapLich_(new Date()); } catch (e) { console.error('Nhắc lập lịch: ' + e); }
}

/**
 * v10: Phiếu "Chờ tiếp nhận" quá 5 phút (NHAC_XN_PHUT) chưa được Trực Đội / NV xác nhận → BOT nhắc CA2A,
 * lặp lại mỗi lần trigger 5 phút chạy cho tới khi phiếu được tiếp nhận (hoặc hủy). Không nhắc phiếu của ngày đã qua > 1 ngày.
 */
function nhacXacNhan_() {
  const sh = getSheet_(), last = sh.getLastRow();
  if (last < 2) return;
  const from = Math.max(2, last - 600), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  const props = PropertiesService.getScriptProperties(), phut = Number(P_('NHAC_XN_PHUT') || 5);
  let dem = {}; try { dem = JSON.parse(P_('NHAC_XN') || '{}'); } catch (e) { }
  let khan = {}; try { khan = JSON.parse(P_('NHAC_KHAN') || '{}'); } catch (e) { } const khanMoi = {};
  const moi = {}, now = Date.now(), homQua = parseD_(fmtD_(new Date())).getTime() - 86400e3, hd = docHD_(), goc = docGoc_(), ngung = docNgung_();
  v.forEach(r => {
    if (r[C['Trạng thái']] !== 'Chờ tiếp nhận' || !(r[1] instanceof Date) || hd[r[0]] || ngung[r[0]]) return;   // v22: đang hẹn báo · v23a: quá giờ đã đưa vào danh sách xử lý
    const tGui = goc[r[0]] || r[1].getTime();
    const ngay = r[C['Ngày phục vụ']] instanceof Date ? r[C['Ngày phục vụ']] : parseD_(String(r[C['Ngày phục vụ']]));
    if (ngay && !isNaN(ngay) && parseD_(fmtD_(ngay)).getTime() < homQua) return;
    if (now - tGui < phut * 60e3 - 30e3) { if (dem[r[0]]) moi[r[0]] = dem[r[0]]; return; }
    const n = (dem[r[0]] || 0) + 1; moi[r[0]] = n;
    sendNoiBo_(msgNhac_(r, n));
    try {                                                                   // v24b: leo thang 🚨 KHẨN vào nhóm CA2
      const g = khungGio_(r, ngay), con = g ? Math.round((g.tu - now) / 60e3) : null;
      if ((n > 3 || (con !== null && con <= 30)) && (!khan[r[0]] || now - khan[r[0]] >= 15 * 60e3 - 30e3)) {
        const ok = guiKhan_(r, n, con); if (ok) khan[r[0]] = now;
      }
      if (khan[r[0]]) khanMoi[r[0]] = khan[r[0]];
    } catch (e) { console.error('Cảnh báo khẩn: ' + e); }
  });
  props.setProperty('NHAC_XN', JSON.stringify(moi));
  props.setProperty('NHAC_KHAN', JSON.stringify(khanMoi));
}

/** v24b: phiếu có giờ mở cấp trong ±60 phút quanh mốc giao ca 07:30 / 19:30 → dòng cảnh báo */
function giaoCaSat_(r) {
  const g = khungGio_(r, ngayPhieu_(r)); if (!g) return '';
  const d0 = new Date(g.tu); d0.setHours(0, 0, 0, 0);
  const moc = [-1, 0, 1].flatMap(k => GIAO_CA.map(x => d0.getTime() + k * 86400e3 + x * 60e3)).find(t => Math.abs(g.tu - t) <= 60 * 60e3);
  if (moc === undefined) return '';
  const hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm');
  return '⚠️ PHIẾU GIAO CA: mở cấp ' + hm(g.tu) + ' sát giờ giao ca ' + hm(moc) + ' – Trực Đội CA GIAO tiếp nhận và phân công NV trước khi về.';
}

/** v24b: tin 🚨 KHẨN gửi nhóm CA2A + tin riêng Trực Đội khi phiếu chưa tiếp nhận quá 15 phút hoặc còn ≤ 30 phút đến giờ mở cấp */
function guiKhan_(r, n, con) {
  const m = new ZMsg_(), B = ['b'], RB = ['b', DO];
  const loai = r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi'), cb = loai === 'Đến' ? r[C['CB đến']] : r[C['CB đi']];
  m.add('🚨 KHẨN – PHIẾU CHƯA ĐƯỢC TIẾP NHẬN', RB);
  m.line().add('Chuyến bay ' + cb + ' (' + (loai === 'Đến' ? '🛬 Đến' : '🛫 Đi') + ') · vị trí cầu ' + pad2_(r[C['Cầu']]) + ' · phiếu ' + r[0], B);
  if (taLine_(r)) m.line().add(taLine_(r), RB);
  SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).forEach(([k, t, ma]) => m.line().add('• ' + ma + ' ' + r[C[t + ' - loại']] + (k !== 'nuoc' && r[C[t + ' - thiết bị']] ? ': ' + r[C[t + ' - thiết bị']] : '') + (r[C[t + ' - từ']] ? ' · mở cấp ' + String(r[C[t + ' - từ']]).slice(-5) : '')));
  if (con !== null) m.line().add(con > 0 ? '⏳ Còn ' + con + ' phút đến giờ mở cấp' : '⛔ Đã QUÁ giờ mở cấp ' + (-con) + ' phút', RB);
  m.line().add('BOT đã nhắc ' + n + ' lần (5 phút/lần) chưa có xác nhận.');
  const td = dangTrucAnToan_().filter(p => p.trucDoi && p.uuTien === 0).map(p => p.ten);
  if (td.length) m.line().add('👤 Trực Đội đang trực: ' + td.join(', '), B);
  const sat = giaoCaSat_(r); if (sat) m.line().add(sat, B);
  m.line().add('Đề nghị Trực Đội / NV gần vị trí nhất tiếp nhận và phục vụ NGAY:', B).line().add('👉 ' + appUrl_() + '#tn=' + r[0] + '&nv=' + staffKey_());
  const ok = !!sendNoiBo_(m); guiTrucDoiRieng_(m);                      // v28: KHẨN là tin duy nhất còn gửi riêng Trực Đội
  return ok;
}

function msgNhac_(r, n) {
  const m = new ZMsg_(), B = ['b'], RB = ['b', DO];
  const loai = r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi'), cb = loai === 'Đến' ? r[C['CB đến']] : r[C['CB đi']];
  m.add('⏰ Đề nghị các anh Đội cầu hành khách xác nhận cung cấp dịch vụ cho ', B).add('chuyến bay ' + cb + ' (' + (loai === 'Đến' ? '🛬 Đến' : '🛫 Đi') + ')', RB).add(' tại ', B).add('vị trí cầu ' + pad2_(r[C['Cầu']]), RB);
  m.line().add('Phiếu ' + r[0] + ' · ngày ' + fmtD_(r[C['Ngày phục vụ']]), B);
  if (taLine_(r)) m.line().add(taLine_(r), RB);
  const dv = SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).map(([k, t, ma]) => ma + ' ' + r[C[t + ' - loại']] + (k !== 'nuoc' && r[C[t + ' - thiết bị']] ? ': ' + r[C[t + ' - thiết bị']] : '') + (r[C[t + ' - từ']] ? ' ' + String(r[C[t + ' - từ']]).slice(-5) : ''));
  dv.forEach(x => m.line().add('• ' + x));
  m.line().add('Gửi lúc ' + Utilities.formatDate(r[1], TZ, 'HH:mm') + ' – chưa xác nhận (nhắc lần ' + n + ')');
  const sat = giaoCaSat_(r); if (sat) m.line().add(sat, RB);
  m.line().add('👉 ', B).add(appUrl_() + '#tn=' + r[0] + '&nv=' + staffKey_());
  return m;
}

function msgDoiViTri_(r, cu, moi, thay, ngoaiCau) {
  const m = new ZMsg_(), B = ['b'], RB = ['b', DO];
  const loai = r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi'), cb = loai === 'Đến' ? r[C['CB đến']] : r[C['CB đi']];
  m.add('🔀 ACDM ĐỔI VỊ TRÍ ĐỖ · PHIẾU ' + r[0], RB);
  m.line().add((loai === 'Đến' ? '🛬 ' : '🛫 ') + cb, B).add(' · ' + fmtD_(r[C['Ngày phục vụ']]) + ' · ').add('VỊ TRÍ ' + pad2_(cu) + ' → ' + (ngoaiCau ? moi : pad2_(moi)), RB);
  if (ngoaiCau) {
    m.line().add('⚠️ Vị trí mới KHÔNG có cầu hành khách – phiếu giữ nguyên, Trực Đội liên hệ hãng để hủy / ghi Không thực hiện.', B);
  } else {
    m.line().add('Phiếu đã TỰ CHUYỂN sang vị trí ' + pad2_(moi) + ' (giữ nguyên dịch vụ, thời gian):');
    SVC_LIST.forEach(([k, t, ma]) => {
      if (!thay[k]) return;
      m.line().add('• ' + ma + ': ' + thay[k].loai + (thay[k].tb ? ' · ' + thay[k].tb : ''), RB);
      if (thay[k].note) m.add(' – ' + thay[k].note, B);
    });
  }
  m.line().add('Trạng thái: ' + r[C['Trạng thái']] + (r[C['NV được phân công']] ? ' · NV phân công: ' + r[C['NV được phân công']] + ' → chuyển sang vị trí mới' : ''), B);
  if (r[C['Trạng thái']] === 'Chờ tiếp nhận') m.line().add('👉 Trực Đội tiếp nhận: ', B).add(appUrl_() + '#tn=' + r[0] + '&nv=' + staffKey_());
  return m;
}


/* ======================= 10. KIỂM TRA PHIẾU HÀNG LOẠT / ĐẦU CA (v19 – 24/12/2026) ======================= */
/**
 * Chạy cùng trigger 5 phút (dongBoViTriACDM). BOT gửi CA2A 1 tin tổng hợp:
 *  (a) LÔ PHIẾU: cùng 1 thẻ gửi ≥ LO_MIN phiếu trong 30 phút (gửi xong ≥ 5 phút) – rà 1 lần;
 *  (b) ĐẦU CA: 07:30 và 19:30 (cùng lúc giao ca) rà toàn bộ phiếu còn hiệu lực của ca nhận.
 * Mỗi phiếu có vấn đề kèm link ✅ Xác nhận (#tn=) và ❌ Từ chối (#tc= → Không thực hiện + báo nhóm hãng);
 * các phiếu "Chờ tiếp nhận" không có vấn đề kèm 1 link tiếp nhận tất cả.
 * Tiêu chí: sai so ACDM · trùng thiết bị chồng giờ · giờ đóng cấp lệch TOBT > 2 giờ hoặc cấp > 3 giờ · thiết bị đang dừng hoạt động.
 */
const LO_MIN = 3, LO_PHUT = 30, KT_CA = GIAO_CA;   // v23g: rà soát đầu ca đúng mốc giao ca

function ctxKT_(mo) {
  const fl = {}, st = {};
  return {
    rows: mo,
    lay: d => { const k = fmtD_(d); if (!fl[k]) { try { fl[k] = allFlights_(d).all; } catch (e) { fl[k] = []; } } return fl[k]; },
    st: cau => { if (!st[cau]) { try { st[cau] = standStatus_(cau); } catch (e) { st[cau] = {}; } } return st[cau]; }
  };
}
const ngayPhieu_ = r => parseD_(fmtD_(r[C['Ngày phục vụ']] instanceof Date ? r[C['Ngày phục vụ']] : parseD_(String(r[C['Ngày phục vụ']]))));
/** v26: tìm chuyến cặp Turnaround cùng tàu (REG) trên ACDM – Đến → Đi kế tiếp / Đi → Đến trước đó (trong 24 giờ) */
function timTurnaround_(loai, cb, soDK, cau, ngay) {
  const nR = x => String(x || '').replace(/[^A-Z0-9]/gi, '').toUpperCase(), cbN = normCb_(cb);
  if (!(ngay instanceof Date) || isNaN(ngay) || !cbN) return '';
  const ymdN = Utilities.formatDate(ngay, TZ, 'yyyy-MM-dd');
  const ds = [-1, 0, 1].flatMap(k => { const d = new Date(ngay); d.setDate(d.getDate() + k); try { return allFlights_(d).all; } catch (e) { return []; } });
  const ms = f => { const t = Date.parse(String(f.gioFull || '').replace(' ', 'T')); return isNaN(t) ? null : t; };
  const ngayMs = f => Date.parse(String(f.ngayBay || ymdN)) || ngay.getTime();
  const minhDs = ds.filter(f => normCb_(f.cb) === cbN && f.loai === loai);
  const minh = minhDs.find(f => f.ngayBay === ymdN) || minhDs[0];
  const reg = nR(soDK) || (minh ? nR(minh.soDK) : ''), vt = standNo_(cau || (minh && minh.cau)), hang = cbN.slice(0, 2);
  const t0 = minh ? ms(minh) : null, n0 = minh ? ngayMs(minh) : ngay.getTime();
  const cap = ds.filter(f => f.loai !== loai && normCb_(f.cb) !== cbN)
    .filter(f => reg && nR(f.soDK) ? nR(f.soDK) === reg : (standNo_(f.cau) === vt && normCb_(f.cb).slice(0, 2) === hang))   // cùng tàu; thiếu REG → cùng vị trí + cùng hãng
    .map(f => { const t = ms(f), dt = t !== null && t0 !== null ? (loai === 'Đến' ? t - t0 : t0 - t) : null, dn = (loai === 'Đến' ? 1 : -1) * (ngayMs(f) - n0);
      return { f, dt, dn }; })
    .filter(x => x.dt !== null ? x.dt > 0 && x.dt < 864e5 : x.dn >= 0 && x.dn <= 864e5)
    .sort((a, b) => (a.dt === null) - (b.dt === null) || (a.dt || a.dn) - (b.dt || b.dn))[0];
  if (!cap) return '';
  const den = loai === 'Đến' ? cbN : normCb_(cap.f.cb), di = loai === 'Đến' ? normCb_(cap.f.cb) : cbN;
  return 'ĐẾN ' + den + ' → ĐI ' + di;
}
/** v26: bổ sung Turnaround cho phiếu đang hiệu lực còn trống (chuyến cặp có thể xuất hiện trên ACDM sau khi gửi) – tối đa 15 phiếu/lần */
function boSungTA_() {
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return;
  const from = Math.max(2, last - 300), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  let n = 0;
  v.forEach((r, i) => {
    if (n >= 15 || r[C['Turnaround']] || ACTIVE.indexOf(r[C['Trạng thái']]) < 0 || !(r[C['Ngày phục vụ']] instanceof Date)) return;
    const cp = cbPhieu_(r), ta = timTurnaround_(cp.loai, cp.cb, r[C['Số ĐK tàu bay']], r[C['Cầu']], r[C['Ngày phục vụ']]);
    n++; if (ta) sh.getRange(from + i, C['Turnaround'] + 1).setValue(ta);
  });
}
/** v26a: Client ID có thể gồm nhiều máy (phiếu gộp Turnaround): "c1|c2"; phiếu ACDM tạo lại có hậu tố "~…" */
const cids_ = v => String(v || '').split('|').map(x => x.split('~')[0]).filter(String);

/** v26a: phiếu mới cùng tàu (Turnaround), cùng vị trí, khung giờ cấp chồng nhau ±60' với phiếu đang hiệu lực → gộp vào phiếu đó */
function gopTA_(sh, o, d) {
  const last = sh.getLastRow(); if (last < 2) return null;
  const from = Math.max(2, last - 400), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  const ta = o['Turnaround'], m = ta.match(/ĐẾN (\S+) → ĐI (\S+)/); if (!m) return null;
  const cbMoi = normCb_(d.cb), cap = cbMoi === m[1] ? m[2] : m[1], ngay = parseD_(d.ngay), H = 3600e3;
  const ms = x => { const t = gioMs_(x, ngay); return t === null || isNaN(t) ? null : t; };
  const khung = rr => { const t = SVC_LIST.map(([k, tt]) => [ms(rr[C[tt + ' - từ']] || rr[tt + ' - từ']), ms(rr[C[tt + ' - đến']] || rr[tt + ' - đến'])]).filter(x => x[0] !== null); return t.length ? [Math.min(...t.map(x => x[0])), Math.max(...t.map(x => x[1] || x[0]))] : null; };
  const kMoi = (() => { const t = SVC_LIST.map(([k, tt]) => [ms(o[tt + ' - từ']), ms(o[tt + ' - đến'])]).filter(x => x[0] !== null); return t.length ? [Math.min(...t.map(x => x[0])), Math.max(...t.map(x => x[1] || x[0]))] : null; })();
  let idx = -1;
  v.forEach((r, i) => {
    if (idx >= 0 || !r[0] || ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) < 0 || +r[C['Cầu']] !== +d.cau) return;   // v28g: không gộp vào phiếu đã Hoàn thành
    const cpR = cbPhieu_(r).cb; if (cpR === cbMoi) return;
    if (!(r[C['Turnaround']] === ta || cpR === cap)) return;
    // v28g: chỉ gộp với phiếu CÙNG NGÀY phục vụ (hoặc ±1 ngày khi lượt tàu qua nửa đêm) và CÒN HIỆU LỰC – tránh gộp nhầm phiếu cũ (VD CA261221-004 TK164 21/12)
    const nr = parseD_(fmtD_(r[C['Ngày phục vụ']])); if (!(Math.abs(nr - ngay) <= 86400e3)) return;
    const kc = khung(r), now = Date.now();
    if (kc ? kc[1] < now - 2 * H : !(r[1] instanceof Date && now - r[1].getTime() <= 12 * H)) return;   // phiếu cũ đã quá giờ cấp → không gộp
    if (fmtD_(nr) !== fmtD_(ngay) && !(kc && kMoi)) return;                                         // khác ngày: phải có giờ cấp cả 2 phiếu mới xét chồng giờ
    if (kc && kMoi && (kMoi[1] < kc[0] - H || kMoi[0] > kc[1] + H)) return;   // không cùng thời điểm
    idx = i;
  });
  if (idx < 0) return null;
  const row = from + idx, er = v[idx].slice(), id = er[0], them = [], noi = [];
  const set = (h, x) => { er[C[h]] = x; };
  SVC_LIST.forEach(([k, t, ma]) => {
    if (!o[t + ' - loại']) return;
    if (!er[C[t + ' - loại']]) {                                         // dịch vụ mới → thêm nguyên dịch vụ
      [' - loại', ' - từ', ' - đến', ' - phút', ' - thiết bị'].forEach(x => { if (C[t + x] !== undefined && o[t + x] !== undefined) set(t + x, o[t + x]); });
      if (k === 'nuoc') { set('Nước - lượng', o['Nước - lượng']); set('Nước - ĐV lượng', o['Nước - ĐV lượng']); }
      them.push(ma + ' ' + o[t + ' - loại']);
    } else {                                                             // trùng dịch vụ → giữ loại phiếu cũ, nới khung giờ
      const a = [ms(er[C[t + ' - từ']]), ms(o[t + ' - từ'])].filter(x => x !== null), b = [ms(er[C[t + ' - đến']]), ms(o[t + ' - đến'])].filter(x => x !== null);
      if (a.length && b.length) {
        const tu = Math.min(...a), den = Math.max(...b), f = x => Utilities.formatDate(new Date(x), TZ, 'dd/MM/yyyy HH:mm');
        if (f(tu) !== String(er[C[t + ' - từ']]) || f(den) !== String(er[C[t + ' - đến']])) { set(t + ' - từ', f(tu)); set(t + ' - đến', f(den)); set(t + ' - phút', Math.round((den - tu) / 60e3)); noi.push(ma + ' ' + f(tu).slice(-5) + '–' + f(den).slice(-5)); }
      }
      if (String(er[C[t + ' - loại']]) !== String(o[t + ' - loại'])) noi.push(ma + ': phiếu sau xin ' + o[t + ' - loại'] + ', giữ ' + er[C[t + ' - loại']]);
    }
  });
  if (!er[C['CB đến']] && o['CB đến']) { set('CB đến', o['CB đến']); set('Chặng đến', o['Chặng đến']); }
  if (!er[C['CB đi']] && o['CB đi']) { set('CB đi', o['CB đi']); set('Chặng đi', o['Chặng đi']); }
  if (!er[C['Turnaround']]) set('Turnaround', ta);
  if (o['Ghi chú']) set('Ghi chú', [er[C['Ghi chú']], o['Ghi chú']].filter(String).join(' | '));
  set('Client ID', [er[C['Client ID']], d.clientId].filter(String).join('|'));
  const ghi = 'GỘP TURNAROUND: thêm yêu cầu của ' + d.soThe + ' ' + d.hoTen + ' (' + (o['Loại chuyến'] === 'Đến' ? 'Đến ' : 'Đi ') + cbMoi + ')' +
    (them.length ? ' · thêm ' + them.join(', ') : '') + (noi.length ? ' · ' + noi.join('; ') : '') + (them.length || noi.length ? '' : ' · trùng dịch vụ, giữ nguyên');
  set('Lịch sử', String(er[C['Lịch sử']] || '') + '\n' + stamp_() + ' ' + ghi);
  sh.getRange(row, 1, 1, HEADERS.length).setValues([er]);
  const hd = docHD_();
  if (!hd[id]) {
    const msg = msgOrder_(er, null, '', false, mm => {
      mm.line().add('🔗 GỘP PHIẾU TURNAROUND (cùng tàu, cùng vị trí): ' + ghi.replace(/^GỘP TURNAROUND: /, ''), ['b', DO]);
      if (er[C['Trạng thái']] === 'Đã tiếp nhận') mm.line().add('⚠️ Phiếu ĐÃ TIẾP NHẬN' + (er[C['NV được phân công']] ? ' – NV ' + er[C['NV được phân công']] : '') + ' lưu ý cập nhật dịch vụ / giờ cấp', ['b']);
      mm.line();
    });
    sendNoiBo_(msg);
    if (er[C['Trạng thái']] === 'Đã tiếp nhận') guiCA2_(msgCA2_(er, '🔗 BỔ SUNG DỊCH VỤ (GỘP TURNAROUND) PHIẾU', [[ghi.replace(/^GỘP TURNAROUND: /, ''), ['b']], er[C['NV được phân công']] ? ['👷 NV ' + er[C['NV được phân công']] + ' lưu ý cập nhật dịch vụ / giờ cấp', ['b']] : null], true));
  }
  notifyHang_('🔗 ' + cbTA_(er) + ' · vị trí ' + pad2_(d.cau) + ': yêu cầu của ' + d.hoTen + ' (' + cbMoi + ') đã được GỘP vào phiếu ' + id + ' (cùng tàu, cùng vị trí, cùng thời điểm)' +
    (them.length ? '. Thêm: ' + them.join(', ') : '') + (noi.length ? '. ' + noi.join('; ') : '') + '.', id);
  return { ok: true, orderId: id, gop: true, gopMsg: 'Đã GỘP vào phiếu ' + id + ' (' + cbTA_(er) + ', cùng tàu, cùng vị trí)' + (them.length ? ' – thêm ' + them.join(', ') : '') };
}

/** v26: nhãn chuyến bay có Turnaround: "TK252/TK253" (đến/đi) */
const cbTA_ = r => { const ta = String(r[C['Turnaround']] || '').match(/ĐẾN (\S+) → ĐI (\S+)/); return ta ? ta[1] + '/' + ta[2] : (r[C['CB đi']] || r[C['CB đến']]); };
const taLine_ = r => r[C['Turnaround']] ? '🔄 Turnaround: ' + r[C['Turnaround']] : '';

const cbPhieu_ = r => { const loai = r[C['Loại chuyến']] || (r[C['CB đến']] ? 'Đến' : 'Đi'); return { loai: loai, cb: normCb_(loai === 'Đến' ? r[C['CB đến']] : r[C['CB đi']]) }; };
const tbPhieu_ = (r, k, t) => String(r[C[t + ' - thiết bị']] || '').split(/\s*,\s*/).filter(String).map(tachTB_)
  .map(x => { const u = (TB_DANH_MUC[k][+r[C['Cầu']]] || []).find(y => y.ma.replace(/\s/g, '') === x.ma.replace(/\s/g, '')); return u ? { u: u, n: x.n || 1 } : null; }).filter(Boolean);

/** Danh sách vấn đề của 1 phiếu (rỗng = không phát hiện vấn đề) */
function kiemTraPhieu_(r, ctx) {
  const loi = [], H = 3600e3, ngay = ngayPhieu_(r), { loai, cb } = cbPhieu_(r), cau = +r[C['Cầu']], vt = pad2_(cau);
  const hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm'), gio = p => Math.floor(p / 60) + 'h' + pad2_(p % 60);
  // 1. Sai so với ACDM
  let tobt = null;
  try {
    const tim = timChuyenPhieu_(r, loai, cb, ngay, ctx.lay);
    if (!tim.f) loi.push('ACDM: ' + tim.lyDo);
    else {
      if (standNo_(tim.f.cau) >= 0 && standNo_(tim.f.cau) !== cau) loi.push('ACDM ghi ' + cb + ' ở vị trí ' + tim.f.cau + ', phiếu ghi vị trí ' + vt);
      if (loai === 'Đi' && tim.f.xong) loi.push('ACDM: chuyến ' + cb + ' đã rời bến');
      if (loai === 'Đi' && tim.f.gioFull) tobt = gioMs_(tim.f.gioFull, ngay);
    }
  } catch (e) { console.error(e); }
  // 2. Giờ cấp lệch TOBT (chuyến đi) / cấp quá dài
  SVC_LIST.forEach(([k, t, ma]) => {
    if (k === 'nuoc' || !r[C[t + ' - loại']]) return;
    const a = gioMs_(r[C[t + ' - từ']], ngay), b = gioMs_(r[C[t + ' - đến']], ngay);
    if (a !== null && b !== null && b - a > 3 * H) loi.push(ma + ' cấp ' + gio(Math.round((b - a) / 60e3)) + ' (quá 3 giờ)');
    if (tobt !== null && b !== null && Math.abs(b - tobt) > 2 * H)
      loi.push(ma + ' đóng cấp ' + hm(b) + ' lệch TOBT ' + hm(tobt) + ' tới ' + gio(Math.round(Math.abs(b - tobt) / 60e3)));
  });
  // 3. Thiết bị đang dừng hoạt động
  const st = ctx.st(cau);
  [['dien', 'Điện'], ['khi', 'Khí']].forEach(([k, t]) => {
    if (!r[C[t + ' - loại']] || !st[k]) return;
    if (st[k].lock) return loi.push(TEN_TB[k] + ': ' + st[k].msg);
    tbPhieu_(r, k, t).forEach(x => { if ((st[k].down || []).some(y => y.ma === x.u.ma)) loi.push(x.u.ma + ' đang dừng hoạt động'); });
  });
  // 4. Trùng thiết bị, chồng giờ với phiếu khác còn hiệu lực
  [['dien', 'Điện'], ['khi', 'Khí']].forEach(([k, t]) => {
    if (!r[C[t + ' - loại']]) return;
    const a = gioMs_(r[C[t + ' - từ']], ngay), b = gioMs_(r[C[t + ' - đến']], ngay); if (a === null || b === null) return;
    const toi = tbPhieu_(r, k, t);
    ctx.rows.forEach(o => {
      if (o[0] === r[0] || +o[C['Cầu']] !== cau || !o[C[t + ' - loại']]) return;
      const nd = ngayPhieu_(o), oa = gioMs_(o[C[t + ' - từ']], nd), ob = gioMs_(o[C[t + ' - đến']], nd);
      if (oa === null || ob === null || !(a < ob && oa < b)) return;
      const ban = tbPhieu_(o, k, t);
      toi.forEach(x => { const y = ban.find(z => z.u.ma === x.u.ma);
        if (y && x.n + y.n > soDau_(x.u)) loi.push(x.u.ma + ' trùng giờ với phiếu ' + o[0] + ' (' + cbPhieu_(o).cb + ' ' + hm(oa) + '–' + hm(ob) + ')'); });
    });
  });
  return loi;
}

function msgKiemTra_(tieuDe, phu, rows, ctx) {
  const B = ['b'], RB = ['b', DO], key = staffKey_(), url = appUrl_(), MOI_TIN = 4;      // BOT cắt tin ở 2.000 ký tự → tối đa 4 phiếu cảnh báo / tin
  const kq = rows.map(r => ({ r: r, loi: kiemTraPhieu_(r, ctx) }));
  const loi = kq.filter(x => x.loi.length), sach = kq.filter(x => !x.loi.length && x.r[C['Trạng thái']] === 'Chờ tiếp nhận');
  const cho = rows.filter(r => r[C['Trạng thái']] === 'Chờ tiếp nhận').length;
  const dv = r => SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).map(([k, t, ma]) => ma + ' ' + r[C[t + ' - loại']]).join(', ');
  const gioPhieu = r => { const g = khungGio_(r, ngayPhieu_(r)); return g ? Utilities.formatDate(new Date(g.tu), TZ, 'HH:mm') : ''; };
  const nhom = []; for (let i = 0; i < loi.length; i += MOI_TIN) nhom.push(loi.slice(i, i + MOI_TIN));
  const tong = Math.max(1, nhom.length) + (sach.length && nhom.length ? 1 : 0), ms = [];
  const dau = (k) => { const m = new ZMsg_(); m.add('🔎 ' + tieuDe + (tong > 1 ? ' (' + k + '/' + tong + ')' : ''), RB); return m; };
  // Tin 1: tổng quan + nhóm cảnh báo đầu tiên
  (nhom.length ? nhom : [[]]).forEach((g, gi) => {
    const m = dau(gi + 1);
    if (gi === 0) {
      if (phu) m.line().add(phu);
      m.line().add('Tổng ' + rows.length + ' phiếu (' + cho + ' chờ tiếp nhận) · ', B).add('⚠️ ' + loi.length + ' phiếu cần kiểm tra', loi.length ? RB : B);
    }
    g.forEach((x, i) => {
      const r = x.r, vt = pad2_(r[C['Cầu']]);
      m.line().line().add((gi * MOI_TIN + i + 1) + '. ' + r[0] + ' · ' + cbPhieu_(r).cb + ' · vị trí ' + vt + ' · ' + gioPhieu(r) + ' · ' + dv(r) + ' (' + r[C['Trạng thái']] + ')', B);
      x.loi.slice(0, 3).forEach(l => m.line().add('   ⚠️ ' + String(l).slice(0, 160), RB));
      if (r[C['Trạng thái']] === 'Chờ tiếp nhận') m.line().add('   ✅ Xác nhận: ').add(url + '#tn=' + r[0] + '&nv=' + key);
      m.line().add('   ❌ Từ chối: ').add(url + '#tc=' + r[0] + '&nv=' + key);
    });
    ms.push(m);
  });
  if (sach.length) {
    const m = nhom.length ? dau(tong) : ms[0];
    m.line().line().add('✅ ' + sach.length + ' phiếu chờ tiếp nhận không phát hiện vấn đề: ', B).add(sach.map(x => x.r[0] + ' ' + cbPhieu_(x.r).cb + ' (' + pad2_(x.r[C['Cầu']]) + ')').join(', '));
    m.line().add('👉 Tiếp nhận tất cả: ', B).add(url + '#tn=' + sach.map(x => x.r[0]).join(',') + '&nv=' + key);
    if (nhom.length) ms.push(m);
  }
  return { ms: ms, m: ms[0], soLoi: loi.length };
}

function kiemTraLo_(now, epMoc) {
  now = now || new Date();
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return;
  const from = Math.max(2, last - 800), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  const t = now.getTime(), H = 3600e3, props = PropertiesService.getScriptProperties();
  const moTat = v.filter(r => ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) >= 0 && r[1] instanceof Date);
  const hd = docHD_(), mo = moTat.filter(r => !hd[r[0]]), henDs = moTat.filter(r => hd[r[0]]);       // v22: phiếu đang hẹn báo không vào lô / đầu ca
  const ctx = ctxKT_(moTat), hm = x => Utilities.formatDate(new Date(x), TZ, 'HH:mm');
  // (a) Lô phiếu
  let da = {}; try { da = JSON.parse(P_('KT_LO') || '{}'); } catch (e) { }
  Object.keys(da).forEach(id => { if (t - da[id] > 3 * 86400e3) delete da[id]; });
  const nhom = {};
  mo.filter(r => !da[r[0]] && t - r[1].getTime() <= 3 * H).forEach(r => { const k = String(r[C['Số thẻ']]).toUpperCase(); (nhom[k] = nhom[k] || []).push(r); });
  Object.keys(nhom).forEach(k => {
    const ds = nhom[k].sort((a, b) => a[1] - b[1]);
    let cum = [];
    const xet = () => {
      if (cum.length >= LO_MIN && t - cum[cum.length - 1][1].getTime() >= 5 * 60e3) {
        const r0 = cum[0], x = msgKiemTra_('KIỂM TRA LÔ ' + cum.length + ' PHIẾU · ' + r0[C['Họ tên người yêu cầu']] + ' (' + r0[C['Số thẻ']] + (r0[C['Hãng']] ? ', ' + r0[C['Hãng']] : '') + ')',
          'Gửi từ ' + hm(r0[1]) + ' đến ' + hm(cum[cum.length - 1][1]) + ' ngày ' + fmtD_(r0[1]) + '. Đề nghị Trực Đội xác nhận hoặc từ chối ngay các phiếu cần kiểm tra.', cum, ctx);
        x.ms.forEach(m => sendNoiBo_(m)); cum.forEach(r => da[r[0]] = t);
      }
    };
    ds.forEach(r => { if (cum.length && r[1].getTime() - cum[0][1].getTime() > LO_PHUT * 60e3) { xet(); cum = []; } cum.push(r); });
    xet();
  });
  props.setProperty('KT_LO', JSON.stringify(da));
  // (b) Đầu ca – chỉ chạy khi được gọi từ giaoCa_ (07:30 / 19:30) hoặc hàm gửi lại
  if (epMoc === undefined) return;
  const p = now.getHours() * 60 + now.getMinutes(), moc = epMoc !== undefined ? epMoc : KT_CA.find(x => p >= x && p < x + 60);
  if (moc === undefined) return;
  const khoa = Utilities.formatDate(now, TZ, 'yyyyMMdd') + '-' + moc;
  if (epMoc === undefined && P_('KT_CA_LAST') === khoa) return;
  props.setProperty('KT_CA_LAST', khoa);
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const hetCa = moc < 12 * 60 ? d0 + GIAO_CA[1] * 60e3 : d0 + (now.getHours() < 12 ? 0 : 86400e3) + GIAO_CA[0] * 60e3;   // ca ngày hết 19:30; ca đêm hết 07:30 (sau nửa đêm: cùng ngày)
  // v28e: phiếu "Chờ tiếp nhận" đã QUÁ GIỜ cấp (khung giờ kết thúc trước lúc rà soát) KHÔNG đưa vào "tiếp nhận tất cả" – tách riêng để Trực Đội xử lý
  const quaGioCho = [], ca = mo.filter(r => {
    const g = khungGio_(r, ngayPhieu_(r));
    if (r[C['Trạng thái']] === 'Chờ tiếp nhận') { if ((g && g.den < t) || (!g && t - r[1].getTime() > 12 * H)) { quaGioCho.push(r); return false; } return !g || g.tu <= hetCa; }
    return g && g.den >= t && g.tu <= hetCa;
  });
  if (!ca.length && !henDs.length && !quaGioCho.length) return;
  if (quaGioCho.length) {
    const q = new ZMsg_();
    q.add('⏰ ' + quaGioCho.length + ' PHIẾU CHỜ TIẾP NHẬN ĐÃ QUÁ GIỜ CẤP (ca trước để lại)', ['b', DO]);
    quaGioCho.forEach(r => { const g = khungGio_(r, ngayPhieu_(r)); q.line().add('• ' + r[0] + ' ' + cbTA_(r) + ' (' + pad2_(r[C['Cầu']]) + ')' + (g ? ' – hết giờ cấp ' + hm(g.den) + ' ' + Utilities.formatDate(new Date(g.den), TZ, 'dd/MM') : ' – gửi lúc ' + hm(r[1]) + ' ' + fmtD_(r[1]).slice(0, 5) + ', không ghi giờ cấp')); });
    q.line().add('Không tiếp nhận các phiếu này. Đối chiếu ERP: có cấp → Hoàn thành (ghi thực tế); không cấp → Không thực hiện (ghi lý do). Xử lý hàng loạt:', ['b']);
    for (let k = 0; k < quaGioCho.length; k += 15) q.line().add('🧰 ').add(appUrl_() + '#xl=' + quaGioCho.slice(k, k + 15).map(r => r[0]).join(',') + '&nv=' + staffKey_());
    guiTon_(q);
  }
  if (!ca.length && !henDs.length) return;
  const henTxt = henDs.length ? ' ⏳ ' + henDs.length + ' phiếu báo sớm đang hẹn báo (sớm nhất ' + hm(Math.min.apply(null, henDs.map(r => hd[r[0]].hen))) + ') – BOT tự chuyển khi đến giờ.' : '';
  const x = msgKiemTra_('RÀ SOÁT PHIẾU ĐẦU CA ' + (moc < 12 * 60 ? 'NGÀY' : 'ĐÊM') + ' ' + Utilities.formatDate(now, TZ, 'dd/MM'),
    'Các phiếu còn hiệu lực phục vụ trong ca (đến hết ca ' + Utilities.formatDate(new Date(hetCa), TZ, 'HH:mm dd/MM') + ').' + henTxt, ca, ctx);
  x.ms.forEach(m => sendNoiBo_(m));
}

/** Cảnh báo hiện tại của 1 phiếu – app dùng để điền sẵn lý do khi Trực Đội bấm link ❌ Từ chối */
function canhPhieu_(id) {
  try {
    const sh = getSheet_(), last = sh.getLastRow(), from = Math.max(2, last - 800);
    const v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
    const r = v.find(x => x[0] === id); if (!r) return [];
    return kiemTraPhieu_(r, ctxKT_(v.filter(x => ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(x[C['Trạng thái']]) >= 0)));
  } catch (e) { console.error(e); return []; }
}


/* ======================= 11. PHÂN QUYỀN HỦY PHIẾU / BÁO ẢO BẰNG PIN (v20 – 24/12/2026) ======================= */
/**
 * Chỉ Trực Đội / người được ủy quyền mới ghi "Không thực hiện" (Hủy phiếu, Từ chối) hoặc "Báo ảo".
 * Danh sách ở sheet DS_UY_QUYEN (cùng file Sheet phiếu): Họ tên | PIN mới | PIN (mã hóa) | Chức danh | Hiệu lực từ | Hiệu lực đến | Ghi chú.
 *  - Đặt / đổi PIN: gõ 6 chữ số vào cột "PIN mới" → máy chủ tự mã hóa sang cột "PIN (mã hóa)" và xóa số đã gõ (hoặc chạy capNhatPIN).
 *  - Thu hồi quyền: xóa dòng, hoặc ghi "Hiệu lực đến" là ngày đã qua.
 * Sai PIN 5 lần → khóa tên đó 15 phút. Xác thực đúng → máy nhớ 6 giờ (mã phiên), không phải gõ lại PIN.
 */
const UQ_TT = ['Không thực hiện', 'Báo ảo'];
const SHEET_UQ = 'DS_UY_QUYEN', UQ_H = ['Họ tên', 'PIN mới', 'PIN (mã hóa)', 'Chức danh', 'Hiệu lực từ', 'Hiệu lực đến', 'Ghi chú'];
const UQ_SAI_TOI_DA = 5, UQ_KHOA_GIAY = 15 * 60, UQ_PHIEN_GIAY = 6 * 3600;

function sheetUQ_() {
  const ss = getSheet_().getParent();
  let sh = ss.getSheetByName(SHEET_UQ);
  if (!sh) {
    sh = ss.insertSheet(SHEET_UQ);
    sh.getRange(1, 1, 1, UQ_H.length).setValues([UQ_H]).setFontWeight('bold').setBackground('#0b3a6e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, 1, 7).setValues([['(VD) Nguyễn Văn A', '', '', 'Trực Đội', '', '', 'Gõ 6 số vào cột PIN mới – hệ thống tự mã hóa']]);
    khoaSheetUQ_(sh);
  }
  return sh;
}
/** Chỉ admin (chủ sở hữu file – anh Thanh Nam) được sửa DS_UY_QUYEN: gỡ mọi người sửa khác, tắt quyền sửa theo tên miền.
 *  Máy chủ chạy dưới tài khoản chủ sở hữu nên vẫn tự mã hóa PIN được. Trong app không có chức năng đổi PIN. */
function khoaSheetUQ_(sh) {
  try {
    const pr = (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0] || sh.protect()).setDescription('DS_UY_QUYEN – chỉ admin phần mềm được sửa (đặt/đổi PIN, thêm/bớt người được ủy quyền)');
    // Không dùng Session (cần thêm quyền email): chủ sở hữu file luôn giữ quyền sửa, gỡ mọi người còn lại
    const chu = (sh.getParent().getOwner() || { getEmail: () => '' }).getEmail();
    pr.removeEditors(pr.getEditors().filter(u => u.getEmail() !== chu));
    if (pr.canDomainEdit()) pr.setDomainEdit(false);
    return chu || true;
  } catch (e) { console.error('Khóa sheet ' + SHEET_UQ + ': ' + e); return false; }
}
function taoDsUyQuyen() {
  const sh = sheetUQ_(), khoa = khoaSheetUQ_(sh); capNhatPIN();
  try { const pr = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0];
    if (pr) console.log('Người được sửa DS_UY_QUYEN: ' + pr.getEditors().map(u => u.getEmail()).join(', ')); } catch (e) { }
  console.log('Đã có sheet ' + SHEET_UQ + (khoa ? ' (đã khóa: chỉ ' + (khoa === true ? 'chủ sở hữu file' : khoa) + ' được sửa)' : ' – CHƯA khóa được, xem log') +
    '. Nhập Họ tên + PIN mới (6 số) cho từng người được quyền.');
}
const uqSalt_ = () => { let s = P_('UQ_SALT'); if (!s) { s = Utilities.getUuid(); PropertiesService.getScriptProperties().setProperty('UQ_SALT', s); } return s; };
const bamPin_ = pin => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, uqSalt_() + '|' + String(pin).trim()));
const tenChuan_ = x => String(x || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Mã hóa các PIN mới gõ tay, xóa số gõ tay khỏi sheet */
function capNhatPIN() {
  const sh = sheetUQ_(), last = sh.getLastRow(); if (last < 2) return 0;
  const v = sh.getRange(2, 1, last - 1, UQ_H.length).getValues(); let n = 0;
  v.forEach((r, i) => {
    const pin = String(r[1]).trim(); if (!pin) return;
    if (!/^\d{6}$/.test(pin)) { sh.getRange(i + 2, 7).setValue('⚠️ PIN phải đúng 6 chữ số – gõ lại vào cột PIN mới'); sh.getRange(i + 2, 2).clearContent(); return; }
    sh.getRange(i + 2, 3).setValue(bamPin_(pin)); sh.getRange(i + 2, 2).clearContent(); n++;
  });
  return n;
}
function dsUyQuyen_() {
  capNhatPIN();
  const sh = sheetUQ_(), last = sh.getLastRow(); if (last < 2) return [];
  const homNay = parseD_(fmtD_(new Date())).getTime();
  return sh.getRange(2, 1, last - 1, UQ_H.length).getValues().filter(r => String(r[0]).trim() && !/^\(VD\)/.test(r[0])).map(r => {
    const tu = r[4] ? parseD_(r[4] instanceof Date ? r[4] : String(r[4])).getTime() : 0, den = r[5] ? parseD_(r[5] instanceof Date ? r[5] : String(r[5])).getTime() : Infinity;
    return { ten: String(r[0]).trim(), hash: String(r[2]), chucDanh: String(r[3]), coPin: !!String(r[2]).trim(), conHieuLuc: homNay >= tu && homNay <= den };
  });
}
/** d.uqTok (mã phiên) hoặc d.uqTen + d.uqPin → { ok, ten, tok? } */
function xacThucUQ_(d) {
  const cache = CacheService.getScriptCache();
  if (d.uqTok) {
    const ten = cache.get('uqTok_' + d.uqTok);
    if (ten && dsUyQuyen_().some(x => tenChuan_(x.ten) === tenChuan_(ten) && x.conHieuLuc && x.coPin)) return { ok: true, ten: ten };
    if (!d.uqPin) return { ok: false, error: 'UQ', msg: 'Phiên xác thực đã hết hạn – nhập lại PIN.' };
  }
  const ten = String(d.uqTen || '').trim(), kKhoa = 'uqSai_' + tenChuan_(ten);
  if (!ten || !d.uqPin) return { ok: false, error: 'UQ', msg: 'Hủy phiếu / Báo ảo / Lưu – xóa phân công chỉ dành cho Trực Đội hoặc người được ủy quyền – chọn tên và nhập PIN.' };
  const sai = +(cache.get(kKhoa) || 0);
  if (sai >= UQ_SAI_TOI_DA) return { ok: false, error: 'UQ_KHOA', msg: 'Sai PIN quá ' + UQ_SAI_TOI_DA + ' lần – tên "' + ten + '" bị khóa 15 phút.' };
  const nguoi = dsUyQuyen_().find(x => tenChuan_(x.ten) === tenChuan_(ten));
  if (!nguoi || !nguoi.conHieuLuc || !nguoi.coPin || nguoi.hash !== bamPin_(d.uqPin)) {
    cache.put(kKhoa, String(sai + 1), UQ_KHOA_GIAY);
    console.warn('Xác thực hủy phiếu sai: ' + ten + ' (lần ' + (sai + 1) + ')');
    return { ok: false, error: 'UQ', msg: !nguoi ? '"' + ten + '" không có trong danh sách được ủy quyền.' : !nguoi.conHieuLuc ? 'Quyền của "' + ten + '" đã hết hiệu lực.' :
      'PIN không đúng (còn ' + (UQ_SAI_TOI_DA - sai - 1) + ' lần thử).' };
  }
  cache.remove(kKhoa);
  const tok = Utilities.getUuid().replace(/-/g, '');
  cache.put('uqTok_' + tok, nguoi.ten, UQ_PHIEN_GIAY);
  return { ok: true, ten: nguoi.ten, tok: tok };
}


/* ======================= 12. HÀNG ĐỢI PHIẾU BÁO SỚM (v22 – 26/12/2026) ======================= */
/**
 * Phiếu gửi sớm (giờ hẹn báo còn > 5 phút) không báo ngay: ca hiện tại nhận 1 tin gộp "XẾP HÀNG ĐỢI", không link, không nhắc.
 * Giờ hẹn báo = TOBT − HANG_DOI_GIO giờ (mặc định 2 giờ = 120 phút); giờ mở cấp sớm hơn thì lấy giờ mở cấp − 60 phút;
 * không có TOBT (chuyến đến / ACDM thiếu) thì giờ mở cấp − HANG_DOI_GIO giờ. Tính lại mỗi 5 phút theo ACDM.
 * Đến giờ hẹn: BOT gửi tin phiếu mới + link tiếp nhận như bình thường, nhắc 5 phút tính từ lúc này.
 * Trực Đội tiếp nhận / hủy sớm trên tab Tiếp nhận → phiếu tự ra khỏi hàng đợi.
 */
/** Mốc báo Đội Cầu: TOBT − HANG_DOI_GIO giờ (mặc định 2 giờ = 120 phút, v23) */
const hangDoiGio_ = () => { const x = parseFloat(P_('HANG_DOI_GIO')); return x > 0 ? x : 2; };
const docHD_ = () => { try { return JSON.parse(P_('HEN_BAO') || '{}'); } catch (e) { return {}; } };
const ghiHD_ = hd => PropertiesService.getScriptProperties().setProperty('HEN_BAO', JSON.stringify(hd));
const docGoc_ = () => { try { return JSON.parse(P_('NHAC_GOC') || '{}'); } catch (e) { return {}; } };

function henBao_(r, ctx) {
  const H = 3600e3, gio = hangDoiGio_(), ngay = ngayPhieu_(r), { loai, cb } = cbPhieu_(r);
  let tobt = null;
  if (loai === 'Đi') try { const tim = timChuyenPhieu_(r, loai, cb, ngay, ctx.lay); if (tim.f && tim.f.gioFull && !tim.f.xong) tobt = gioMs_(tim.f.gioFull, ngay); } catch (e) { }
  const g = khungGio_(r, ngay), c = [];
  if (tobt !== null) c.push(tobt - gio * H);
  if (g) c.push(g.tu - (tobt !== null ? H : gio * H));
  return c.length ? Math.min.apply(null, c) : 0;
}

/** v24a: căn cứ giờ hẹn để ghi trong tin – chuyến đi: TOBT − 120'; chuyến đến / mở cấp sớm: giờ mở cấp − N' */
function canCuHen_(r, hen) {
  const ngay = ngayPhieu_(r), g = khungGio_(r, ngay), p = Math.round(hangDoiGio_() * 60), hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm');
  if (g && Math.abs(g.tu - hen) <= 60e3 * (p + 1) && Math.abs(g.tu - hen - p * 60e3) < 60e3) return 'chuyến ' + (cbPhieu_(r).loai === 'Đến' ? 'đến' : 'đi') + ', mở cấp ' + hm(g.tu) + ' − ' + p + "'";
  if (g && Math.abs(g.tu - hen - 3600e3) < 60e3) return 'mở cấp ' + hm(g.tu) + " − 60'";
  return 'TOBT ' + hm(hen + p * 60e3) + ' − ' + p + "'";
}

function hangDoi_(nowMs) {
  const now = nowMs || Date.now(), hd = docHD_(), ids = Object.keys(hd);
  if (!ids.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const sh = getSheet_(), last = sh.getLastRow(), from = Math.max(2, last - 800);
    const v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
    const ctx = ctxKT_(v.filter(r => ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) >= 0));
    const goc = docGoc_(), moiTB = [], hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm dd/MM');
    Object.keys(goc).forEach(id => { if (now - goc[id] > 3 * 86400e3) delete goc[id]; });
    ids.forEach(id => {
      const i = v.findIndex(r => r[0] === id), r = v[i];
      if (!r || r[C['Trạng thái']] !== 'Chờ tiếp nhận') { delete hd[id]; return; }          // đã tiếp nhận sớm / hủy / sửa
      const hen = henBao_(r, ctx) || 0; hd[id].hen = hen;
      if (hen <= now + 60e3) {                                                                  // đến giờ → báo Đội Cầu
        const row = from + i, canh = kiemTraPhieu_(r, ctx);
        if (!canh.length) datTuTN_(r);                                            // v29
        const ok = sendNoiBo_(msgOrder_(r, null, '', false, m => {
          m.add('⏰ PHIẾU HẸN BÁO – ĐẾN GIỜ PHỤC VỤ (gửi lúc ' + gioGui_(r) + ')', ['b', DO]);
          canh.forEach(l => m.line().add('⚠️ ' + l, ['b', DO]));
          m.line();
        }));
        sh.getRange(row, C['Zalo'] + 1).setValue(ok ? 'OK' : 'LỖI');
        log_(sh, row, 'Đến giờ hẹn báo – BOT chuyển Đội Cầu');
        try {                                                                                     // v23b: báo nhóm hãng – KHÔNG kèm link nội bộ
          const cbH = cbTA_(r), dv = SVC_LIST.filter(([kk, t]) => r[C[t + ' - loại']]).map(([kk, t, ma]) => ma + ' ' + r[C[t + ' - loại']]).join(', ');
          const tH = '📨 ' + cbH + ' · vị trí ' + pad2_(r[C['Cầu']]) + ': phiếu yêu cầu ' + id + (dv ? ' (' + dv + ')' : '') +
            ' đã được chuyển Đội Cầu hành khách – đang chờ tiếp nhận.';
          notifyHang_({ text: tH, styles: [{ start: 0, len: tH.indexOf(':'), st: ['b'] }] }, id);
        } catch (e) { console.error('Báo nhóm hãng: ' + e); }
        goc[id] = now; delete hd[id];
      } else if (!hd[id].tb) { moiTB.push(r); hd[id].tb = 1; }
    });
    if (moiTB.length) {
      for (let k = 0; k < moiTB.length; k += 12) {
        const g = moiTB.slice(k, k + 12), m = new ZMsg_(), B = ['b'];
        m.add('📥 PHIẾU BÁO SỚM – XẾP HÀNG ĐỢI: ' + moiTB.length + ' phiếu' + (moiTB.length > 12 ? ' (' + (k / 12 + 1) + '/' + Math.ceil(moiTB.length / 12) + ')' : ''), ['b', DO]);
        g.forEach(r => m.line().add('• ' + r[0] + ' · ' + cbPhieu_(r).cb + ' · vị trí ' + pad2_(r[C['Cầu']]) + ' · ' +
          SVC_LIST.filter(([kk, t]) => r[C[t + ' - loại']]).map(([kk, t, ma]) => ma + ' ' + r[C[t + ' - loại']]).join(', ') + ' → ', B).add('báo lúc ' + hm(hd[r[0]].hen), ['b', DO]).add(' (' + canCuHen_(r, hd[r[0]].hen) + ')'));
        m.line().add('Đây là tin báo trước, phiếu CHƯA cần tiếp nhận. Ca hiện tại không cần thao tác; đến giờ hẹn BOT gửi tin tiếp nhận kèm link cho ca phục vụ.');
        sendNoiBo_(m);
      }
    }
    ghiHD_(hd); PropertiesService.getScriptProperties().setProperty('NHAC_GOC', JSON.stringify(goc));
  } finally { lock.releaseLock(); }
}


/* ===================== 13. v23a – DỌN PHIẾU NHẮC CŨ (chạy tay 1 lần) =====================
 * Chạy hàm xemPhieuCu  → chỉ ghi Nhật ký (Execution log), không gửi gì, không đổi gì.
 * Chạy hàm xuLyPhieuCu → áp dụng:
 *   A. Phiếu "Chờ tiếp nhận" còn sớm hơn mốc TOBT − 120 phút → đưa vào hàng đợi, ngừng nhắc; đến giờ BOT tự báo lại.
 *   B. Phiếu đã đến giờ phục vụ, chưa hết giờ cấp → giữ nguyên, vẫn nhắc (cần tiếp nhận ngay).
 *   C. Phiếu đã quá giờ đóng cấp mà vẫn "Chờ tiếp nhận" → NGỪNG NHẮC, gửi 1 tin danh sách kèm link
 *      để Trực Đội xử lý: Hoàn thành (ghi thực tế) hoặc HỦY PHIẾU (cần PIN). Không tự đổi trạng thái.
 */
const docNgung_ = () => { try { return JSON.parse(P_('NHAC_NGUNG') || '{}'); } catch (e) { return {}; } };
function xemPhieuCu() { return xuLyPhieuCu_(false); }
function xuLyPhieuCu() { return xuLyPhieuCu_(true); }
function xuLyPhieuCu_(apDung, giaoCa) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) { console.log('Hệ thống đang bận, chạy lại sau 1 phút.'); return; }
  try {
    const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return;
    const from = Math.max(2, last - 800), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
    const now = Date.now(), homQua = parseD_(fmtD_(new Date())).getTime() - 86400e3;
    const hd = docHD_(), ngung = docNgung_(), hm = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm dd/MM');
    const cho = v.map((r, i) => ({ r, row: from + i })).filter(o => o.r[0] && o.r[C['Trạng thái']] === 'Chờ tiếp nhận' && !hd[o.r[0]] && (giaoCa || !ngung[o.r[0]]));   // giao ca: nhắc lại cả phiếu quá giờ đã ngừng nhắc
    const ctx = ctxKT_(cho.map(o => o.r)), A = [], B = [], Cq = [];
    cho.forEach(o => {
      const r = o.r, ngay = ngayPhieu_(r);
      if (ngay && !isNaN(ngay) && parseD_(fmtD_(ngay)).getTime() < homQua) return;
      const g = khungGio_(r, ngay), hen = henBao_(r, ctx) || 0;
      if (g && g.den < now) Cq.push(Object.assign(o, { g }));
      else if (hen > now + 60e3) A.push(Object.assign(o, { hen }));
      else B.push(o);
    });
    const gio = x => { const t = String(x || '').match(/(\d{1,2}:\d{2})\s*$/); return t ? t[1] : ''; };
    const dong = o => { const r = o.r, cp = cbPhieu_(r);
      const dv = SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).map(([k, t, ma]) => ma + ' ' + r[C[t + ' - loại']] +
        (gio(r[C[t + ' - từ']]) ? ' ' + gio(r[C[t + ' - từ']]) + (gio(r[C[t + ' - đến']]) ? '–' + gio(r[C[t + ' - đến']]) : '') : '')).join(', ');
      return '✈️ Chuyến ' + cbTA_(r) + ' (' + (cp.loai === 'Đến' ? 'Đến' : 'Đi') + ') · vị trí ' + pad2_(r[C['Cầu']]) + ' · ' + fmtD_(ngayPhieu_(r)) + (dv ? ' · ' + dv : '') + ' · phiếu ' + r[0]; };
    console.log((apDung ? 'ÁP DỤNG' : 'XEM THỬ (chưa đổi gì)') + ' – tổng ' + (A.length + B.length + Cq.length) + ' phiếu đang nhắc');
    console.log('A. Đưa vào hàng đợi (' + A.length + '):'); A.forEach(o => console.log('   ' + dong(o) + ' → báo lúc ' + hm(o.hen)));
    console.log('B. Đang đến giờ – vẫn nhắc, cần tiếp nhận ngay (' + B.length + '):'); B.forEach(o => console.log('   ' + dong(o)));
    console.log('C. Quá giờ đóng cấp – ngừng nhắc, Trực Đội xử lý (' + Cq.length + '):'); Cq.forEach(o => console.log('   ' + dong(o) + ' (hết giờ cấp ' + hm(o.g.den) + ')'));
    if (!apDung) { console.log('→ Kiểm tra xong, chạy hàm xuLyPhieuCu để áp dụng.'); return; }
    if (giaoCa && !A.length && !B.length && !Cq.length) { console.log('Giao ca: không có phiếu tồn cần nhắc.'); return; }

    A.forEach(o => { hd[o.r[0]] = { hen: o.hen, tb: 1 }; log_(sh, o.row, 'Dọn phiếu cũ: xếp hàng đợi, báo lúc ' + hm(o.hen)); });
    Cq.forEach(o => { if (!ngung[o.r[0]]) { ngung[o.r[0]] = now; log_(sh, o.row, (giaoCa ? 'Giao ca' : 'Dọn phiếu cũ') + ': quá giờ, ngừng nhắc – chờ Trực Đội xử lý'); } });
    Object.keys(ngung).forEach(id => { if (now - ngung[id] > 7 * 86400e3) delete ngung[id]; });
    ghiHD_(hd); PropertiesService.getScriptProperties().setProperty('NHAC_NGUNG', JSON.stringify(ngung));

    const link = id => appUrl_() + '#tn=' + id + '&nv=' + staffKey_();
    const m = new ZMsg_(), B0 = ['b'];
    m.add((giaoCa ? '🔁 GIAO CA – PHIẾU TỒN CẦN CA NHẬN XỬ LÝ – ' : '🧹 DỌN PHIẾU NHẮC – ') + stamp_(), ['b', DO]);
    if (!giaoCa || A.length) m.line().add('⏳ Chuyển hàng đợi (ngừng nhắc, BOT báo lại lúc TOBT − ' + Math.round(hangDoiGio_() * 60) + ' phút): ' + A.length + ' phiếu', B0);
    if (!giaoCa || B.length) m.line().add('🔔 Đang đến giờ – cần tiếp nhận ngay: ' + B.length + ' phiếu', B0);
    if (!giaoCa || Cq.length) m.line().add('⛔ Quá giờ cấp – đã ngừng nhắc, đề nghị Trực Đội xử lý: ' + Cq.length + ' phiếu', ['b', DO]);
    if (giaoCa && B.length) {
      m.line().add('🔔 PHIẾU ĐANG ĐẾN GIỜ – CA NHẬN TIẾP NHẬN NGAY:', ['b', DO]);
      B.slice(0, 6).forEach(o => m.line().add('• ' + dong(o), B0).line().add('👉 ' + link(o.r[0])));
      if (B.length > 6) m.line().add('… và ' + (B.length - 6) + ' phiếu khác – xem các tin nhắc 5 phút/lần.');
    }
    const msgs = [m];
    for (let k = 0; k < Cq.length; k += 6) {
      const x = new ZMsg_();
      x.add('⛔ PHIẾU QUÁ GIỜ CHƯA XÁC NHẬN' + (Cq.length > 6 ? ' (' + (k / 6 + 1) + '/' + Math.ceil(Cq.length / 6) + ')' : ''), ['b', DO]);
      Cq.slice(k, k + 6).forEach(o => x.line().add('• ' + dong(o) + ' · hết giờ ' + hm(o.g.den), B0).line().add('👉 ' + link(o.r[0])));
      x.line().add('Đã cấp: bấm 🏁 Hoàn thành, ghi giờ thực tế. Không cấp: HỦY PHIẾU (cần PIN).');
      msgs.push(x);
    }
    msgs.forEach((x, i) => (i === 0 && B.length) ? sendNoiBo_(x) : guiTon_(x));   // v31a: phần phiếu tồn tắt mặc định   // v28j: phiếu tồn → CA6 rà soát; phiếu đang đến giờ vẫn ở CA2A
    console.log('Đã áp dụng và gửi ' + msgs.length + ' tin vào nhóm Đội CA.');
  } finally { lock.releaseLock(); }
}


/** v23f – Chạy tay: gửi lại tin "RÀ SOÁT PHIẾU ĐẦU CA" cho ca đang trực (tính tới thời điểm bấm Run). */
function guiLaiRaSoatDauCa() {
  const now = new Date(), p = now.getHours() * 60 + now.getMinutes();
  const moc = (p >= GIAO_CA[0] - 30 && p < GIAO_CA[1] - 30) ? KT_CA[0] : KT_CA[1];   // 07:00–18:59: ca ngày; còn lại: ca đêm
  kiemTraLo_(now, moc);
  console.log('Đã gửi lại tin rà soát ' + (moc < 12 * 60 ? 'CA NGÀY' : 'CA ĐÊM') + ' lúc ' + Utilities.formatDate(now, TZ, 'HH:mm dd/MM') + ' (nếu ca không có phiếu nào thì BOT không gửi).');
}


/** v23h: phiếu "Đã tiếp nhận" quá giờ đóng cấp mà ERP chưa có → gom theo NV, kèm link để bấm Hoàn thành / Hủy */
function guiChuaHoanThanh_(now) {
  now = now || new Date();
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return;
  const v = sh.getRange(2, 1, last - 1, HEADERS.length).getValues(), ad = ngayApDung_(), t = now.getTime();
  const ds = v.filter(r => r[0] && r[C['Trạng thái']] === 'Đã tiếp nhận' && r[1] instanceof Date && r[1] >= ad)
    .filter(r => { const g = khungGio_(r, ngayPhieu_(r)); return g && g.den < t; });
  if (!ds.length) return;
  const link = id => appUrl_() + '#tn=' + id + '&nv=' + staffKey_(), hm = x => Utilities.formatDate(new Date(x), TZ, 'HH:mm dd/MM');
  const theoNV = {}; ds.forEach(r => { const n = String(r[C['NV được phân công']] || r[C['NV tiếp nhận']] || 'Chưa ghi NV').trim(); (theoNV[n] = theoNV[n] || []).push(r); });
  const dong = [];
  Object.keys(theoNV).sort().forEach(n => {
    dong.push({ nv: n });
    theoNV[n].forEach(r => { const cp = cbPhieu_(r), g = khungGio_(r, ngayPhieu_(r));
      dong.push({ r, txt: '✈️ ' + cbTA_(r) + ' · vị trí ' + pad2_(r[C['Cầu']]) + ' · hết giờ ' + hm(g.den) + ' · phiếu ' + r[0] }); });
  });
  const msgs = []; let m = null, dem = 0, phan = 0;
  const moi = () => { m = new ZMsg_(); phan++; dem = 0;
    m.add('📝 PHIẾU CHƯA HOÀN THÀNH – ERP CHƯA CÓ BẢN GHI: ' + ds.length + ' phiếu' + (phan > 1 ? ' (tiếp ' + phan + ')' : ''), ['b', DO]); msgs.push(m); };
  moi();
  dong.forEach(x => {
    if (x.nv) { if (dem >= 6) moi(); m.line().add('👤 ' + x.nv + ':', ['b']); return; }
    if (dem >= 7) { moi(); }
    m.line().add('• ' + x.txt).line().add('   👉 ' + link(x.r[0])); dem++;
  });
  m.line().add('Đã cấp: nhập ERP module 07 (hệ thống tự Hoàn thành trong vòng 1 giờ) hoặc bấm 🏁 Hoàn thành. Không cấp: HỦY PHIẾU (cần PIN).');
  const xl = new ZMsg_();                                                       // v23i: link xử lý hàng loạt cho Trực Đội
  xl.add('🧰 TRỰC ĐỘI XỬ LÝ HÀNG LOẠT ' + ds.length + ' phiếu tồn', ['b', DO]);
  xl.line().add('Mở link → tích chọn → 🏁 Hoàn thành (phiếu đã cấp) hoặc ⛔ Không thực hiện (phiếu không cấp, nhập PIN 1 lần).');
  for (let k = 0; k < ds.length; k += 15) xl.line().add('👉 ' + (ds.length > 15 ? 'Nhóm ' + (k / 15 + 1) + ': ' : '')).add(appUrl_() + '#xl=' + ds.slice(k, k + 15).map(r => r[0]).join(',') + '&nv=' + staffKey_());
  msgs.push(xl);
  msgs.forEach(x => guiTon_(x));                                   // v28j: danh sách phiếu chưa hoàn thành → CA6
}


/* ======================= 13. QUẢN TRỊ VIÊN (v27 – 28/12/2026) ======================= */
/**
 * Trang quản trị: https://phutro-nia.pages.dev/#admin – xem lịch sử TẤT CẢ phiếu dạng bảng, tìm theo số hiệu CB / thời gian yêu cầu.
 * Cài mật khẩu (chỉ anh – chủ script): Script Properties → thêm ADMIN_USER (VD: admin) và ADMIN_PASS (mật khẩu ≥ 8 ký tự)
 *   → chạy hàm datMatKhauAdmin() một lần: mật khẩu được mã hóa vào ADMIN_HASH, ADMIN_PASS bị xóa. Đổi mật khẩu: làm lại y như vậy.
 * Sai 5 lần → khóa 15 phút. Phiên đăng nhập 6 giờ (giới hạn của Google Cache). Chỉ đọc – không sửa được phiếu từ trang này.
 */
const AD_SAI_TOI_DA = 5, AD_KHOA_GIAY = 900, AD_PHIEN_GIAY = 21600, AD_MAX = 2000;
const bamAdmin_ = (u, p) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, uqSalt_() + '|ADMIN|' + tenChuan_(u) + '|' + String(p)));
function datMatKhauAdmin() {
  const pr = PropertiesService.getScriptProperties(), u = String(pr.getProperty('ADMIN_USER') || 'admin').trim(), p = pr.getProperty('ADMIN_PASS');
  if (!p) { if (pr.getProperty('ADMIN_HASH')) return console.log('Đã có mật khẩu quản trị (tài khoản: ' + u + '). Muốn đổi: thêm ADMIN_PASS rồi chạy lại.'); throw new Error('Chưa có ADMIN_PASS trong Script Properties'); }
  if (String(p).length < 8) throw new Error('Mật khẩu quản trị cần ít nhất 8 ký tự');
  pr.setProperty('ADMIN_USER', u); pr.setProperty('ADMIN_HASH', bamAdmin_(u, p)); pr.deleteProperty('ADMIN_PASS');
  pr.setProperty('ADMIN_VER', String(Date.now()));                      // đổi mật khẩu → mọi phiên cũ hết hiệu lực
  console.log('Đã cài mật khẩu quản trị cho tài khoản "' + u + '" (ADMIN_PASS đã xóa).');
}
function admin_(d) {
  if (P_('ADMIN_PASS')) { try { datMatKhauAdmin(); } catch (e) { console.warn(e.message); } }
  const cache = CacheService.getScriptCache(), ver = P_('ADMIN_VER') || '0';
  if (!P_('ADMIN_HASH')) return { ok: false, error: 'ADMIN_OFF', msg: 'Chưa cài tài khoản quản trị (ADMIN_USER / ADMIN_PASS trong Script Properties).' };
  if (d.action === 'adminLogin') {
    const sai = +(cache.get('adSai') || 0);
    if (sai >= AD_SAI_TOI_DA) return { ok: false, error: 'ADMIN_KHOA', msg: 'Sai quá ' + AD_SAI_TOI_DA + ' lần – trang quản trị bị khóa 15 phút.' };
    const u = String(d.user || '').trim();
    if (tenChuan_(u) !== tenChuan_(P_('ADMIN_USER') || 'admin') || bamAdmin_(u, d.pass || '') !== P_('ADMIN_HASH')) {
      cache.put('adSai', String(sai + 1), AD_KHOA_GIAY); console.warn('Đăng nhập quản trị sai (lần ' + (sai + 1) + ')');
      return { ok: false, error: 'ADMIN_SAI', msg: 'Sai tài khoản hoặc mật khẩu (còn ' + (AD_SAI_TOI_DA - sai - 1) + ' lần thử).' };
    }
    cache.remove('adSai');
    const tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    cache.put('adTok_' + tok, ver, AD_PHIEN_GIAY);
    return { ok: true, tok: tok, user: P_('ADMIN_USER') || 'admin', hetHan: AD_PHIEN_GIAY, nv: staffKey_() };   // v32: đăng nhập Quản trị → máy mở luôn chức năng Tiếp nhận YC
  }
  if (!d.tok || cache.get('adTok_' + d.tok) !== ver) return { ok: false, error: 'ADMIN_HET', msg: 'Phiên quản trị đã hết hạn – đăng nhập lại.' };
  if (d.action === 'adminLogout') { cache.remove('adTok_' + d.tok); return { ok: true }; }
  if (d.action === 'adminList') return adminList_(d);
  return { ok: false, error: 'Lệnh quản trị không hợp lệ' };
}
/** d.q: số hiệu CB / mã phiếu / hãng / số ĐK / tên – số thẻ; d.tu, d.den: yyyy-MM-dd; d.theo: 'gui' (thời gian yêu cầu) | 'ngay' (ngày phục vụ); d.tt: trạng thái */
function adminList_(d) {
  const sh = getSheet_(), n = sh.getLastRow() - 1; if (n < 1) return { ok: true, items: [], tong: 0, khop: 0 };
  const v = sh.getRange(2, 1, n, HEADERS.length).getValues();
  const ngayMs = x => { if (!x) return NaN; const m = String(x).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], m[2] - 1, +m[3]).getTime() : NaN; };
  const tu = ngayMs(d.tu), den = ngayMs(d.den) + 86400000, theo = d.theo === 'ngay' ? 'ngay' : 'gui';
  const q = String(d.q || '').trim(), qn = normCb_(q), qt = tenChuan_(q);
  const tt = String(d.tt || '').trim();
  const thoiGian = r => {                                             // mốc lọc theo ngày (ms, giờ VN)
    if (theo === 'gui') return r[1] instanceof Date ? r[1].getTime() : NaN;
    const x = r[C['Ngày phục vụ']]; if (x instanceof Date) return x.getTime();
    const m = String(x || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(+m[3], m[2] - 1, +m[1]).getTime() : NaN;
  };
  const khopQ = r => {
    if (!q) return true;
    const ma = [r[0], r[C['CB đến']], r[C['CB đi']], r[C['Turnaround']], r[C['Số ĐK tàu bay']], r[C['Số thẻ']]].map(normCb_);
    if (qn && ma.some(x => x && x.indexOf(qn) >= 0)) return true;
    return [r[C['Hãng']], r[C['Họ tên người yêu cầu']], r[C['Đơn vị (trên thẻ)']], r[C['NV tiếp nhận']], r[C['NV được phân công']]].some(x => tenChuan_(x).indexOf(qt) >= 0);
  };
  const loc = v.filter(r => {
    if (!r[0]) return false;
    if (tt && String(r[C['Trạng thái']]) !== tt) return false;
    if (!isNaN(tu) || !isNaN(den)) { const t = thoiGian(r); if (isNaN(t) || (!isNaN(tu) && t < tu) || (!isNaN(den) && t >= den)) return false; }
    return khopQ(r);
  });
  const fT = x => x instanceof Date ? Utilities.formatDate(x, TZ, 'dd/MM/yyyy HH:mm') : String(x || '');
  const hm = x => x instanceof Date ? Utilities.formatDate(x, TZ, 'HH:mm') : String(x || '').replace(/^.*(\d{2}:\d{2}).*$/, '$1');
  const dv = (r, t, ma, pre) => {
    const l = r[C[pre + t + ' - loại']]; if (!l) return '';
    if (t === 'Nước') return ma + ' ' + l + (r[C[pre + 'Nước - lượng']] ? ' ' + r[C[pre + 'Nước - lượng']] + ' ' + (r[C[pre ? 'TT Nước - ĐV' : 'Nước - ĐV lượng']] || '') : '');
    return ma + ' ' + l + (r[C[pre + t + ' - từ']] ? ' ' + hm(r[C[pre + t + ' - từ']]) + '–' + hm(r[C[pre + t + ' - đến']]) : '') + (!pre && r[C[t + ' - thiết bị']] ? ' (' + r[C[t + ' - thiết bị']] + ')' : '');
  };
  const dvs = (r, pre) => [dv(r, 'Điện', 'GPU', pre), dv(r, 'Khí', 'PCA', pre), dv(r, 'Nước', 'PWS', pre)].filter(String).join(' · ');
  const dem = {}; loc.forEach(r => { const s = String(r[C['Trạng thái']] || ''); dem[s] = (dem[s] || 0) + 1; });
  const items = loc.slice().sort((a, b) => (b[1] instanceof Date ? b[1].getTime() : 0) - (a[1] instanceof Date ? a[1].getTime() : 0)).slice(0, AD_MAX).map(r => ({
    id: r[0], gui: fT(r[1]), ngay: fmtD_(r[C['Ngày phục vụ']]), cau: r[C['Cầu']], hang: r[C['Hãng']],
    cbDen: r[C['CB đến']], cbDi: r[C['CB đi']], ta: r[C['Turnaround']] || '', soDK: r[C['Số ĐK tàu bay']], loaiTB: r[C['Loại tàu bay']],
    dv: dvs(r, ''), ttDv: dvs(r, 'TT '), hoTen: r[C['Họ tên người yêu cầu']], soThe: r[C['Số thẻ']], donVi: r[C['Đơn vị (trên thẻ)']],
    vaiTro: r[C['Vai trò']], dt: r[C['Điện thoại']], trangThai: r[C['Trạng thái']], nv: r[C['NV tiếp nhận']], tgTN: fT(r[C['Thời gian tiếp nhận']]),
    pc: r[C['NV được phân công']], lyDo: r[C['Lý do (hủy/sửa/không TH)']], thayThe: r[C['Thay thế cho']], ghiChu: r[C['Ghi chú']],
    doiVT: r[C['ACDM đổi vị trí']], chenhLech: r[C['Chênh lệch phiếu/thực tế']], erp: r[C['ERP đối khớp']], anhThe: r[C['Ảnh thẻ (link)']],
    lichSu: String(r[C['Lịch sử']] || '')
  }));
  return { ok: true, items: items, tong: n, khop: loc.length, dem: dem, catBot: loc.length > AD_MAX };
}

/* ======================= 14. THÔNG BÁO CHUYỂN NHÓM CA2 → CA2A (v28c – 28/12/2026) ======================= */
/** Chạy 1 lần: BOT chính gửi nhóm CA2, BOT CA2A gửi nhóm CA2A – thông báo phân luồng và cách thức vận hành */
function guiThongBaoChuyenNhom() {
  if (!CA2A_()) return console.log('Chưa khai báo ZALO_CHAT_ID_CA2A – chưa gửi thông báo.');
  const [a, b] = msgThongBaoChuyenNhom_();
  console.log('Nhóm CA2  (' + a.text.length + ' ký tự): ' + sendZalo_(a));
  console.log('Nhóm CA2A (' + b.text.length + ' ký tự): ' + sendZalo_(b, CA2A_()));
}
function msgThongBaoChuyenNhom_() {
  const B = ['b'], RB = ['b', DO];
  const a = new ZMsg_();
  a.add('📢 THÔNG BÁO: CHUYỂN TIN PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ T2 SANG NHÓM CA2A', RB);
  a.line().add('Từ ngày 28/12/2026, để tin nhắn tại nhóm CA2 không bị trôi, không ảnh hưởng công tác điều hành khai thác hằng ngày, các bản tin tiếp nhận phiếu yêu cầu dịch vụ phụ trợ (GPU / PCA / PWS) tại T2 được chuyển sang ')
   .add('nhóm CA2A – Nhóm tiếp nhận dịch vụ phụ trợ T2', B).add(' (gồm Trực Đội, cán bộ tổ, kíp trưởng T2).');
  a.line().line().add('Nhóm CA2 từ nay chỉ nhận:', B);
  a.line().add('1. ✅ PHÂN CÔNG CẤP DỊCH VỤ: vị trí, dịch vụ, thiết bị, giờ cấp, NV thực hiện.');
  a.line().add('2. ❌ / ⛔ / 🔀 DỪNG CẤP: phiếu đã phân công bị hãng hủy, không thực hiện, ACDM đổi vị trí → NV dừng chuẩn bị.');
  a.line().add('3. 🔗 BỔ SUNG PHIẾU: thêm dịch vụ khi gộp chuyến đến / đi cùng tàu (Turnaround).');
  a.line().add('4. 📊 Tóm tắt phụ trợ lúc giao ca 07:30 / 19:30.');
  a.line().line().add('NV được phân công:', B).add(' chuẩn bị, cấp đúng thiết bị, đúng giờ trong tin; cấp xong cập nhật ERP (hệ thống tự Hoàn thành phiếu theo ERP). Phiếu cần hủy hoặc có thay đổi tại hiện trường: báo Trực Đội, hoặc đề nghị hãng chủ động hủy phiếu.');
  const b = new ZMsg_();
  b.add('📢 NHÓM CA2A – TIẾP NHẬN DỊCH VỤ PHỤ TRỢ T2: CÁCH THỨC VẬN HÀNH', RB);
  b.line().add('Thành viên: Trực Đội, cán bộ tổ, kíp trưởng T2. Mọi tin làm việc của phiếu yêu cầu phụ trợ gửi tại đây; nhóm CA2 chỉ nhận tin phân công và kết quả.');
  b.line().line().add('1. PHIẾU MỚI: ', B).add('BOT gửi tin kèm link 👉. Trực Đội bấm link → chọn tên Trực Đội → chọn NV được phân công → TIẾP NHẬN. BOT tự gửi tin ✅ PHÂN CÔNG sang CA2 và báo nhóm hãng.');
  b.line().add('2. NHẮC / KHẨN: ', B).add('chưa tiếp nhận sau 5 phút BOT nhắc 5 phút/lần; nhắc 4 lần hoặc còn ≤ 30 phút đến giờ mở cấp → 🚨 KHẨN (gửi thêm tin riêng Trực Đội), 15 phút/lần.');
  b.line().add('3. PHIẾU GỬI SỚM ', B).add('(trước TOBT quá 120 phút): xếp hàng đợi, đến giờ BOT tự chuyển kèm link tiếp nhận.');
  b.line().add('4. ACDM ĐỔI VỊ TRÍ: ', B).add('phiếu cũ tự hủy, phiếu mới tự tạo → Trực Đội tiếp nhận lại, phân công lại. Vị trí mới không có thiết bị → Không thực hiện.');
  b.line().add('5. GỘP TURNAROUND: ', B).add('chuyến đến / đi cùng tàu, cùng vị trí, cùng thời điểm tự gộp 1 phiếu.');
  b.line().add('6. HỦY / TỪ CHỐI / BÁO ẢO: ', B).add('chỉ Trực Đội hoặc người được ủy quyền (nhập PIN). Hãng hủy: BOT báo kèm người hủy, lý do; phiếu đã phân công thì báo CA2 dừng cấp.');
  b.line().add('7. GIAO CA 07:30 / 19:30: ', B).add('bản tin đầy đủ + danh sách phiếu tồn kèm link 🧰 xử lý hàng loạt; ca sau rà soát, cập nhật trước khi nhận ca.');
  b.line().add('8. HOÀN THÀNH: ', B).add('tự động theo ERP (giờ thực tế); phiếu chưa có ERP xử lý theo danh sách 📝.');
  b.line().line().add('⚠️ Không chuyển tiếp link tiếp nhận / link nội bộ sang nhóm hãng hoặc người ngoài Đội.', RB);
  return [a, b];
}


/* ======================= 15. TỰ ĐÓNG PHIẾU TỒN QUÁ HẠN (v28h – 29/12/2026) ======================= */
/**
 * Chạy lúc giao ca (sau đối khớp ERP): phiếu "Chờ tiếp nhận" đã QUÁ GIỜ CẤP ≥ TU_DONG_GIO giờ (không ghi giờ: gửi ≥ 12 giờ),
 * không có bản ghi ERP → hệ thống chuyển "Không thực hiện", ghi lý do, báo CA2A + nhóm hãng 1 lần → BOT thôi nhắc phiếu cũ.
 * Phiếu có ERP thì giữ nguyên để Trực Đội ghi Hoàn thành. Chạy tay: dongPhieuTonNgay().
 */
const TU_DONG_GIO = 6;
function dongPhieuTonNgay() { console.log('Đã chuyển Phiếu cần rà soát: ' + chuyenCanRaSoat_(new Date(), true)); }   // v28m: thay tự đóng bằng chuyển 'Cần rà soát'
function tuDongDongPhieuTon_(now, log) {
  now = now || new Date();
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return 0;
  const from = Math.max(2, last - 800), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues();
  const t = now.getTime(), H = 3600e3, hd = docHD_(), hm = x => Utilities.formatDate(new Date(x), TZ, 'HH:mm dd/MM');
  const ds = [];
  v.forEach((r, i) => {
    if (!r[0] || r[C['Trạng thái']] !== 'Chờ tiếp nhận' || hd[r[0]] || !(r[1] instanceof Date)) return;
    const erp = String(r[C['ERP đối khớp']] || '');
    if (erp && !/không có|không thấy|chưa có/i.test(erp)) return;                                // có ERP → Trực Đội xử lý (Hoàn thành)
    const g = khungGio_(r, ngayPhieu_(r));
    const het = g ? g.den : r[1].getTime() + 12 * H;
    if (t - het < (g ? TU_DONG_GIO * H : 0)) return;
    ds.push({ r, row: from + i, het, g });
  });
  if (log) console.log('Phiếu tồn quá hạn sẽ tự đóng: ' + ds.length);
  if (!ds.length) return 0;
  const m = new ZMsg_();
  m.add('🗂 TỰ ĐÓNG ' + ds.length + ' PHIẾU TỒN QUÁ HẠN (không ai tiếp nhận, không có ERP)', ['b', DO]);
  ds.forEach(o => {
    const r = o.r, ly = 'Hệ thống tự đóng: quá giờ cấp (' + (o.g ? 'hết ' + hm(o.het) : 'không ghi giờ, gửi ' + hm(r[1])) + '), không có Trực Đội tiếp nhận, không có bản ghi ERP';
    sh.getRange(o.row, C['Trạng thái'] + 1).setValue('Không thực hiện');
    sh.getRange(o.row, C['Lý do (hủy/sửa/không TH)'] + 1).setValue(ly);
    log_(sh, o.row, 'TỰ ĐÓNG – Không thực hiện: ' + ly);
    m.line().add('• ' + r[0] + ' ' + cbTA_(r) + ' (' + pad2_(r[C['Cầu']]) + ') · ' + fmtD_(ngayPhieu_(r)).slice(0, 5) + (o.g ? ' · hết giờ cấp ' + hm(o.het) : ''));
    try { notifyHang_('⛔ ' + cbTA_(r) + ' · vị trí ' + pad2_(r[C['Cầu']]) + ': phiếu yêu cầu ' + r[0] + ' (' + fmtD_(ngayPhieu_(r)) + ') đã QUÁ GIỜ CẤP và không được tiếp nhận – hệ thống đóng phiếu (Không thực hiện). Nếu đã được cấp thực tế, đề nghị liên hệ Trực Đội Cầu hành khách để xác nhận.'); } catch (e) { console.error(e); }
  });
  m.line().add('Trạng thái → Không thực hiện. Nếu thực tế có cấp: Trực Đội mở phiếu (Quản trị / Tìm phiếu) báo Đội trưởng xử lý, ghi ERP đúng.', ['b']);
  guiRaSoat_(m);
  try { const ng = docNgung_(); ds.forEach(o => delete ng[o.r[0]]); PropertiesService.getScriptProperties().setProperty('NHAC_NGUNG', JSON.stringify(ng)); } catch (e) { }
  return ds.length;
}


/* v28i – nhóm CA6 nhận bản tin giao ca phụ trợ. Lấy mã nhóm: chạy layChatIdNhomCA2A (đọc tin của BOT CA6) → copy chat_id dòng tieuDe nhóm CA6 → Script Properties ZALO_CHAT_ID_CA6 → chạy guiThuCA6 */
function guiThuCA6() {
  if (!CA6_()) return console.log('Chưa khai báo ZALO_CHAT_ID_CA6');
  console.log(sendZalo_('✅ BOT Phiếu yêu cầu dịch vụ phụ trợ: từ nay nhóm CA6 nhận BẢN TIN GIAO CA phụ trợ T2 lúc 07:30 và 19:30 hằng ngày.', CA6_()));
}

/* ======================= 16. BÁO CÁO RÀ SOÁT PHỤ TRỢ 09:00 HẰNG NGÀY → CA6 (v28k – 29/12/2026) ======================= */
/**
 * 09:00 mỗi ngày: đối khớp ERP → lập file Excel rà soát (Tổng hợp · Cần xử lý · Lệch ERP · Tất cả phiếu 30 ngày · ERP T2 14 ngày)
 * → lưu thư mục Drive "RA_SOAT_PHU_TRO" → gửi nhóm CA2 và CA6 MỘT tin tóm tắt kèm link (không gửi danh sách dài).
 * File KHÔNG chứa link nội bộ tiếp nhận (người có link chỉ xem); mở phiếu xử lý qua app (Tìm phiếu / Quản trị).
 * Quyền xem link: thuộc tính RS_CHIA_SE = ANYONE (mặc định, ai có link xem được – như file kiểm tra ERP) | DOMAIN | KHONG.
 * Cài lịch 1 lần: chạy caiLichRaSoat9h(). Thử ngay: guiBaoCaoRaSoatNgay().
 */
function caiLichRaSoat9h() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'baoCaoRaSoatPhuTro') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('baoCaoRaSoatPhuTro').timeBased().atHour(9).nearMinute(0).everyDays(1).inTimezone(TZ).create();
  console.log('Đã cài: báo cáo rà soát phụ trợ gửi CA6 lúc 09:00 hằng ngày (Google chạy trong khoảng 09:00–09:15).');
}
function guiBaoCaoRaSoatNgay() { return baoCaoRaSoatPhuTro(); }
function baoCaoRaSoatPhuTro() {
  try { doiKhopERP(); } catch (e) { console.error('Đối khớp ERP: ' + e); }
  try { chuyenCanRaSoat_(new Date()); } catch (e) { console.error(e); }
  const now = new Date(), H = 3600e3, hmd = d => d ? Utilities.formatDate(new Date(d), TZ, 'dd/MM/yyyy HH:mm') : '';
  const sh = getSheet_(), n = sh.getLastRow() - 1; if (n < 1) return;
  const v = sh.getRange(2, 1, n, HEADERS.length).getValues().filter(r => r[0]);
  const g = (r, h) => r[C[h]], dvs = r => SVC_LIST.filter(([k, t]) => r[C[t + ' - loại']]).map(([k, t, ma]) => ma + ' ' + r[C[t + ' - loại']] +
    (k === 'nuoc' ? (r[C['Nước - lượng']] ? ' · ' + r[C['Nước - lượng']] + (r[C['Nước - ĐV lượng']] === '%' ? '%' : ' ' + r[C['Nước - ĐV lượng']]) : '')
                  : (r[C[t + ' - thiết bị']] ? ' (' + r[C[t + ' - thiết bị']] + ')' : '') + (r[C[t + ' - từ']] ? ' ' + String(r[C[t + ' - từ']]).slice(-5) + '–' + String(r[C[t + ' - đến']]).slice(-5) : ''))).join(' · ');
  const tts = r => SVC_LIST.filter(([k, t]) => r[C['TT ' + t + ' - loại']]).map(([k, t, ma]) => ma + ' ' + r[C['TT ' + t + ' - loại']] +
    (k === 'nuoc' ? ' ' + (r[C['TT Nước - lượng']] || '') + (r[C['TT Nước - ĐV']] || '') : ' ' + String(r[C['TT ' + t + ' - từ']] || '').slice(-5) + '–' + String(r[C['TT ' + t + ' - đến']] || '').slice(-5))).join(' · ');
  const het = r => { const k = khungGio_(r, ngayPhieu_(r)); return k ? k.den : null; };
  const loaiLech = e => { const k = []; [['Khác loại', 'Khác loại'], ['Vượt phiếu', 'Vượt phiếu'], ['ERP có', 'Phiếu đóng – ERP có cấp'], ['Không sử dụng', 'ERP không có bản ghi'], ['Không có phiếu', 'ERP có – không có phiếu']]
    .forEach(([a, b]) => { if (String(e).indexOf(a) >= 0 && k.indexOf(b) < 0) k.push(b); }); return k.join(', '); };
  const tu30 = now.getTime() - 30 * 86400e3, gui = r => r[1] instanceof Date ? r[1].getTime() : 0;
  const tat = v.filter(r => gui(r) >= tu30).sort((a, b) => gui(b) - gui(a));
  const can = v.filter(r => ['Chờ tiếp nhận', 'Đã tiếp nhận', 'Cần rà soát'].indexOf(g(r, 'Trạng thái')) >= 0).map(r => ({ r, h: het(r) || gui(r) })).sort((a, b) => a.h - b.h);
  const lech = tat.filter(r => loaiLech(g(r, 'ERP đối khớp')));
  const dem = {}; tat.forEach(r => { const s = g(r, 'Trạng thái'); dem[s] = (dem[s] || 0) + 1; });
  const qua24 = can.filter(o => now - o.h >= 24 * H).length, qua2 = can.filter(o => now - o.h >= 2 * H && now - o.h < 24 * H).length;
  const theoNV = {}; can.forEach(o => { const k = g(o.r, 'NV được phân công') || '(chưa phân công)'; theoNV[k] = (theoNV[k] || 0) + 1; });
  const lechKL = lech.filter(r => /Khác loại|Vượt phiếu/.test(loaiLech(g(r, 'ERP đối khớp')))).length;

  const ten = 'Ra_soat_phu_tro_T2_' + Utilities.formatDate(now, TZ, 'dd.MM.yyyy_HHmm');
  const ss = SpreadsheetApp.create(ten), BLUE = '#1F3864';
  const bang = (s, top, hd, rows, rong) => {
    s.getRange(top, 1, 1, hd.length).setValues([hd]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(BLUE).setWrap(true);
    if (rows.length) s.getRange(top + 1, 1, rows.length, hd.length).setValues(rows).setVerticalAlignment('top');
    (rong || []).forEach((w, i) => s.setColumnWidth(i + 1, w)); s.setFrozenRows(top);
    if (rows.length) s.getRange(top, 1, rows.length + 1, hd.length).createFilter();
  };
  // Tổng hợp
  const s0 = ss.getSheets()[0].setName('Tổng hợp');
  s0.getRange(1, 1).setValue('RÀ SOÁT PHIẾU YÊU CẦU DỊCH VỤ PHỤ TRỢ – CẦU HÀNH KHÁCH T2').setFontWeight('bold').setFontSize(14).setFontColor(BLUE);
  s0.getRange(2, 1).setValue('Lập tự động lúc ' + hmd(now) + ' (BOT phụ trợ). Phiếu 30 ngày gần nhất; ERP T2 14 ngày. Mở phiếu xử lý: app phutro-nia.pages.dev → Tìm phiếu / Quản trị.').setFontStyle('italic');
  const tom = [['Phiếu tồn (Chờ / Đã tiếp nhận / Cần rà soát)', can.length], ['…trong đó Phiếu cần rà soát (quá 24 giờ)', can.filter(o => g(o.r, 'Trạng thái') === 'Cần rà soát').length], ['…quá giờ cấp ≥ 24 giờ', qua24], ['…quá giờ cấp 2–24 giờ', qua2],
    ['Phiếu lệch ERP (30 ngày)', lech.length], ['…khác loại / vượt phiếu (cần hãng xác nhận)', lechKL]];
  bang(s0, 4, ['Chỉ tiêu', 'Số phiếu'], tom, [330, 90]);
  const sts = ['Chờ tiếp nhận', 'Đã tiếp nhận', 'Cần rà soát', 'Hoàn thành', 'Không thực hiện', 'Hủy', 'Báo ảo'];
  s0.getRange(11, 1).setValue('Trạng thái phiếu 30 ngày').setFontWeight('bold');
  s0.getRange(12, 1, 1, 2).setValues([['Trạng thái', 'Số phiếu']]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(BLUE);
  s0.getRange(13, 1, sts.length, 2).setValues(sts.map(x => [x, dem[x] || 0]));
  const nvs = Object.keys(theoNV).sort((a, b) => theoNV[b] - theoNV[a]);
  s0.getRange(13 + sts.length + 1, 1).setValue('Phiếu tồn theo NV phân công').setFontWeight('bold');
  s0.getRange(14 + sts.length + 1, 1, 1, 2).setValues([['NV phân công', 'Phiếu tồn']]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(BLUE);
  if (nvs.length) s0.getRange(15 + sts.length + 1, 1, nvs.length, 2).setValues(nvs.map(k => [k, theoNV[k]]));
  // Cần xử lý
  const s1 = ss.insertSheet('Cần xử lý');
  bang(s1, 1, ['Mã phiếu', 'Trạng thái', 'NV phân công', 'Ngày PV', 'Vị trí', 'Hãng', 'Chuyến', 'Dịch vụ yêu cầu', 'Hết giờ cấp', 'Quá giờ (giờ)', 'Người yêu cầu', 'ERP đối khớp', 'Đề xuất xử lý'],
    can.map(o => { const r = o.r, q = Math.max(0, Math.round((now - o.h) / H * 10) / 10), e = String(g(r, 'ERP đối khớp') || '');
      return [r[0], g(r, 'Trạng thái'), g(r, 'NV được phân công') || '(chưa phân công)', fmtD_(ngayPhieu_(r)), pad2_(g(r, 'Cầu')), g(r, 'Hãng'), cbTA_(r), dvs(r), hmd(o.h), q, g(r, 'Họ tên người yêu cầu'), e,
        g(r, 'Trạng thái') === 'Cần rà soát' ? 'Quá 24 giờ – đối chiếu ERP: có cấp → Hoàn thành (ghi thực tế); không → Không thực hiện. Không gửi thông báo.' : g(r, 'Trạng thái') === 'Chờ tiếp nhận' ? 'Đối chiếu ERP: có cấp → Hoàn thành; không → Không thực hiện' : (!e || /Không sử dụng/.test(e) ? 'ERP chưa có bản ghi → NV nhập ERP hoặc Trực Đội ghi Hoàn thành / Không thực hiện' : 'Kiểm tra ERP, ghi Hoàn thành')]; }),
    [110, 100, 150, 85, 55, 50, 110, 300, 120, 80, 150, 300, 300]);
  can.forEach((o, i) => { const q = (now - o.h) / H; if (q >= 24) s1.getRange(i + 2, 10).setBackground('#F8CBAD').setFontColor('#C00000').setFontWeight('bold'); else if (q >= 2) s1.getRange(i + 2, 10).setBackground('#FFE699'); });
  // Lệch ERP
  bang(ss.insertSheet('Lệch ERP'), 1, ['Mã phiếu', 'Ngày PV', 'Vị trí', 'Hãng', 'Chuyến', 'Trạng thái', 'Loại lệch', 'Dịch vụ yêu cầu', 'Thực tế cấp', 'ERP đối khớp (chi tiết)', 'NV phân công'],
    lech.map(r => [r[0], fmtD_(ngayPhieu_(r)), pad2_(g(r, 'Cầu')), g(r, 'Hãng'), cbTA_(r), g(r, 'Trạng thái'), loaiLech(g(r, 'ERP đối khớp')), dvs(r), tts(r), g(r, 'ERP đối khớp'), g(r, 'NV được phân công')]),
    [110, 85, 55, 50, 110, 110, 200, 300, 220, 480, 150]);
  // Tất cả phiếu 30 ngày
  bang(ss.insertSheet('Tất cả phiếu 30 ngày'), 1, ['Mã phiếu', 'Gửi lúc', 'Ngày PV', 'Vị trí', 'Hãng', 'CB đến', 'CB đi', 'Dịch vụ yêu cầu', 'Người yêu cầu', 'Vai trò', 'Trạng thái', 'NV tiếp nhận', 'NV phân công', 'Thực tế cấp', 'ERP đối khớp', 'Lý do hủy/sửa/không TH', 'Ghi chú'],
    tat.map(r => [r[0], hmd(r[1]), fmtD_(ngayPhieu_(r)), pad2_(g(r, 'Cầu')), g(r, 'Hãng'), g(r, 'CB đến'), g(r, 'CB đi'), dvs(r), g(r, 'Họ tên người yêu cầu'), g(r, 'Vai trò'), g(r, 'Trạng thái'), g(r, 'NV tiếp nhận'), g(r, 'NV được phân công'), tts(r), g(r, 'ERP đối khớp'), g(r, 'Lý do (hủy/sửa/không TH)'), g(r, 'Ghi chú')]),
    [110, 120, 85, 55, 50, 70, 70, 300, 150, 120, 110, 140, 140, 220, 380, 220, 200]);
  // ERP T2 14 ngày
  try {
    const esh = SpreadsheetApp.openById(P_('ERP_SHEET_ID') || P_('FLIGHT_SHEET_ID')).getSheetByName(P_('ERP_TAB') || 'ERP_PHU_TRO');
    if (esh && esh.getLastRow() > 1) {
      const ev = esh.getRange(1, 1, esh.getLastRow(), 14).getValues(), tu14 = now.getTime() - 14 * 86400e3;
      const rows = ev.slice(1).filter(x => { const d = x[0] instanceof Date ? x[0] : parseD_(String(x[0]).trim()); return d instanceof Date && d.getTime() >= tu14 && String(x[3]) === 'T2'; })
        .map(x => x.map(c => c instanceof Date ? Utilities.formatDate(c, TZ, 'dd/MM/yyyy') : c));
      bang(ss.insertSheet('ERP T2 14 ngày'), 1, ev[0].map(String), rows.reverse(), []);
    }
  } catch (e) { console.error('ERP 14 ngày: ' + e); }
  SpreadsheetApp.flush();
  // Xuất Excel, lưu Drive, mở quyền xem
  const blob = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(ten + '.xlsx');
  const it = DriveApp.getFoldersByName('RA_SOAT_PHU_TRO'), thu = it.hasNext() ? it.next() : DriveApp.createFolder('RA_SOAT_PHU_TRO');
  const file = thu.createFile(blob); DriveApp.getFileById(ss.getId()).setTrashed(true);
  const che = String(P_('RS_CHIA_SE') || 'ANYONE').toUpperCase();
  try { if (che === 'ANYONE') file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); else if (che === 'DOMAIN') file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.error('Mở quyền xem: ' + e); }
  try { const cu = thu.getFiles(), moc = now.getTime() - 30 * 86400e3; while (cu.hasNext()) { const f = cu.next(); if (f.getDateCreated().getTime() < moc) f.setTrashed(true); } } catch (e) { }
  // MỘT tin tóm tắt + link
  const top = nvs.slice(0, 5).map(k => k + ' ' + theoNV[k]).join(', ');
  const m = new ZMsg_();
  m.add('📊 BÁO CÁO RÀ SOÁT PHỤ TRỢ T2 – ' + Utilities.formatDate(now, TZ, 'dd/MM/yyyy'), ['b', DO]);
  m.line().add('• Phiếu tồn chưa hoàn thành: ' + can.length + (can.length ? ' (Phiếu cần rà soát – quá 24h: ' + qua24 + ', quá giờ 2–24h: ' + qua2 + ')' : ''), ['b']);
  if (top) m.line().add('• Nhiều phiếu tồn nhất: ' + top);
  m.line().add('• Lệch ERP 30 ngày: ' + lech.length + ' phiếu (khác loại / vượt phiếu: ' + lechKL + ')');
  m.line().add('• 30 ngày: ' + tat.length + ' phiếu – Hoàn thành ' + (dem['Hoàn thành'] || 0) + ', Hủy ' + (dem['Hủy'] || 0) + ', Không TH ' + (dem['Không thực hiện'] || 0));
  m.line().add('👉 Anh em đối khớp, xử lý theo file: ', ['b']).add(file.getUrl());
  m.line().add('(Trang "Cần xử lý": nhập ERP còn thiếu, Trực Đội ghi Hoàn thành / Không thực hiện trên app.)');
  // v28n: cùng MỘT tin gửi nhóm CA2 (BOT chính) và nhóm CA6 (BOT CA6) – 1 lần/ngày lúc 09:00
  try { sendZalo_(m, CA2_()); } catch (e) { console.error('Báo cáo → CA2: ' + e); }
  if (CA6_()) { try { sendZalo_(m, CA6_()); } catch (e) { console.error('Báo cáo → CA6: ' + e); } }
  console.log('Đã gửi báo cáo rà soát: ' + file.getUrl());
  return file.getUrl();
}


/* ======================= 17. PHIẾU CẦN RÀ SOÁT (v28m – 29/12/2026) ======================= */
/**
 * Anh Thanh Nam chốt 29/12/2026: phiếu tồn QUÁ 24 GIỜ sau giờ đóng cấp (không ghi giờ: 24 giờ sau khi gửi) chỉ còn tác dụng KIỂM SOÁT.
 * → tự chuyển trạng thái "Cần rà soát", KHÔNG gửi tin (CA2A, CA2, CA6, nhóm hãng); không nhắc, không vào bản tin tồn.
 * → mọi cập nhật sau đó (Hoàn thành / Không thực hiện / Hủy / tự hoàn thành theo ERP) đều im lặng, chỉ ghi Lịch sử.
 * → theo dõi qua báo cáo rà soát 09:00 (trang "Cần xử lý") và trang Quản trị.
 */
function quaHan24_(r) {
  const g = khungGio_(r, ngayPhieu_(r)), now = Date.now();
  if (g) return now - g.den >= 24 * 3600e3;
  return r[1] instanceof Date && now - r[1].getTime() >= 24 * 3600e3;
}
function chuyenCanRaSoat_(now, log) {
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return 0;
  const from = Math.max(2, last - 1500), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues(), hd = docHD_();
  let n = 0;
  v.forEach((r, i) => {
    if (!r[0] || ['Chờ tiếp nhận', 'Đã tiếp nhận'].indexOf(r[C['Trạng thái']]) < 0 || hd[r[0]] || !quaHan24_(r)) return;
    sh.getRange(from + i, C['Trạng thái'] + 1).setValue('Cần rà soát');
    log_(sh, from + i, 'Quá 24 giờ sau giờ cấp, chưa hoàn thành (' + r[C['Trạng thái']] + ') → Phiếu cần rà soát: chỉ kiểm soát, không thông báo');
    n++;
  });
  if (log) console.log('Chuyển ' + n + ' phiếu sang "Cần rà soát"');
  return n;
}


/* ======================= 18. TỰ TIẾP NHẬN & PHÂN CÔNG THEO LỊCH TRỰC (v29 – 29/12/2026) ======================= */
/**
 * Nguồn: API lịch trực ca-noibai.org (export-recent) – mỗi bản ghi {kip, shift C1..C4, date, position "Tên + số cầu", notes}.
 * Phiếu mới (hoặc phiếu báo sớm đến giờ, phiếu ACDM tạo lại ở vị trí mới) KHÔNG có cảnh báo/trùng:
 *   ca theo giờ mở cấp (07:30–19:30 → C3 ngày đó; 19:30–07:30 → C4, sau 0h lấy C4 ngày hôm trước),
 *   tìm NV có số cầu của phiếu trong "position" → tự chuyển Đã tiếp nhận: NV tiếp nhận = NV được phân công = người đó;
 *   CA2 nhận tin ✅ PHÂN CÔNG, nhóm hãng nhận "đã tiếp nhận". Không tìm được / API lỗi → giữ quy trình cũ (link tiếp nhận ở CA2A).
 * Script Properties: LICH_TRUC_KEY (bắt buộc – apiKey của API), LICH_TRUC_URL (tùy chọn), TU_TIEP_NHAN = 0 để tắt.
 * Thử: xemLichTruc() – in phân công ca hiện tại theo từng vị trí.
 */
var TU_TN_ = [];
function lichTrucMap_() {
  const cache = CacheService.getScriptCache(), ck = 'LT_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMddHH') + (new Date().getMinutes() < 30 ? 'a' : 'b');
  const c = cache.get(ck); if (c) return JSON.parse(c);
  let key = String(P_('LICH_TRUC_KEY') || '').trim(); if (!key) throw new Error('Chưa khai báo LICH_TRUC_KEY');
  const mk = key.match(/apiKey=([^&\s]+)/i); if (mk) key = mk[1];                 // v29a: lỡ dán cả đường link → tự lấy phần mã
  key = key.replace(/^["'\s]+|["'\s]+$/g, '');
  const now = new Date(), url = (P_('LICH_TRUC_URL') || 'https://ca-noibai.org/api/schedules/export-recent') +
    '?month=' + (now.getMonth() + 1) + '&year=' + now.getFullYear() + '&apiKey=' + encodeURIComponent(key);
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('API lịch trực HTTP ' + res.getResponseCode() + (res.getResponseCode() === 401 ? ' – mã LICH_TRUC_KEY bị từ chối (mã đang đọc dài ' + key.length + ' ký tự, đầu "' + key.slice(0, 4) + '…"; mã đúng dài 64 ký tự). Kiểm tra lại mã hoặc mã đã bị đổi trên hệ thống lịch trực.' : '') + ' ' + res.getContentText().slice(0, 150));
  const js = JSON.parse(res.getContentText()), ds = js.schedules || [];
  const giu = [-1, 0, 1].map(k => Utilities.formatDate(new Date(now.getTime() + k * 86400e3), TZ, 'yyyy-MM-dd'));
  const map = {};
  ds.forEach(x => {
    if (giu.indexOf(x.date) < 0 || ['C1', 'C2', 'C3', 'C4'].indexOf(x.shift) < 0) return;   // v32f: thêm C1 (08:00–15:30), C2 (22:00–06:00 hôm sau)
    const p = phanTichViTri_(x.position); if (!p.ten) return;
    const k = x.date + '|' + x.shift; map[k] = map[k] || [];
    if (p.cau.length) map[k].push({ ten: p.ten, cau: p.cau, vt: String(x.position).trim(), kip: x.kip });
    ghiChuViTri_(x.notes).forEach(g => map[k].push({ ten: p.ten, cau: g.cau, vt: String(x.position).trim() + ' · ghi chú: ' + String(x.notes).trim(), kip: x.kip, tu: g.tu, den: g.den, gc: true }));   // v32e
  });
  try { cache.put(ck, JSON.stringify(map), 1800); } catch (e) { }
  return map;
}
/** "Xuân trường 17,18" · "Cao Khánh - 49/48" · "6. Bùi Ưởng - c2" · "Tạ mạnh hưng 21-22" → {ten:'Xuân Trường', cau:[17,18]} */
function phanTichViTri_(s) {
  s = String(s || '').replace(/^\s*\d+\.\s*/, '').replace(/\b[cC][1-4]\b/g, ' ');
  const m = s.match(/\d/); const ten = (m ? s.slice(0, m.index) : s).replace(/(trực|truc)?\s*(cầu|cau)?\s*[-–,;:/]*\s*$/i, '').replace(/\s+(trực|cầu)\s*$/i, '').trim()
    .replace(/[-–,;:/]+$/, '').trim().split(/\s+/).filter(Boolean).map(w => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1)).join(' ');
  const cau = [], them = n => { if (n >= 1 && n <= 60 && cau.indexOf(n) < 0) cau.push(n); };
  (m ? s.slice(m.index) : '').replace(/(\d{1,2})\s*(?:-|–|—|đến|den|→)\s*(\d{1,2})/gi, (x, a, b) => {      // v32d: "02-08" = cầu 02 → 08 (trước đây chỉ lấy 02 và 08)
    a = +a; b = +b; if (b > a && b - a <= 15) { them(a); CAU_T2.concat([41, 42, 43, 44, 45, 46, 47, 48, 49]).filter(c => c > a && c < b).sort((p, q) => p - q).forEach(them); them(b); } else { them(a); them(b); }
    return ' ';
  }).replace(/\d{1,2}/g, n => { them(+n); return ''; });
  return { ten, cau };
}
function caPhieu_(r) {
  const g = khungGio_(r, ngayPhieu_(r)); let t = g ? g.tu : null;
  if (!t) { const d = ngayPhieu_(r); t = (d instanceof Date && fmtD_(d) === fmtD_(new Date())) || !(d instanceof Date) ? Date.now() : d.getTime() + 12 * 3600e3; }
  const dt = new Date(t), phut = dt.getHours() * 60 + dt.getMinutes();
  if (phut >= GIAO_CA[0] && phut < GIAO_CA[1]) return { ca: 'C3', ngay: Utilities.formatDate(dt, TZ, 'yyyy-MM-dd') };
  return { ca: 'C4', ngay: Utilities.formatDate(phut < GIAO_CA[0] ? new Date(t - 86400e3) : dt, TZ, 'yyyy-MM-dd') };
}
function timNVViTri_(r) {
  const cau = +r[C['Cầu']] === VT_12B ? 12 : +r[C['Cầu']];
  const g0 = khungGio_(r, ngayPhieu_(r)), tPh = g0 ? g0.tu : Date.now();
  const tay = (+r[C['Cầu']] === VT_12B && pcTim_(VT_12B, tPh)) || pcTim_(cau, tPh); if (tay) return tay;   // ƯU TIÊN 1: lịch dán vào app (v31)
  const api = timNVApi_(r, cau); if (api) return api;                         // ƯU TIÊN 2: API lịch trực
  return timBanGiao_(cau, tPh);                                              // v32c: khoảng trống 07:30 / 19:30 – tạm theo lịch dán của ca trước
}
/** v32e – Ghi chú lịch trực kiểu "nhận 03,04 sau 15h30", "trực thêm cầu 5 từ 13h", "nhận 21-22 đến 10h00"
 *  → [{cau:[3,4], tu: 930 (phút), den: null}]. Không ghi giờ → cả ca. */
const CA_PHU = { C1: [480, 930], C2: [1320, 360] };   // v32f: C1 08:00–15:30 · C2 22:00–06:00 hôm sau (phút trong ngày)
function ghiChuViTri_(s) {
  s = String(s || ''); const out = [];
  const re = /(nhận|nhan|thêm|them|kiêm|kiem|trực|truc|hỗ trợ|ho tro|sang|chuyển|chuyen)\s*(?:thêm)?\s*(?:cầu|cau|vị trí|vt)?\s*((?:\d{1,2}\s*(?:[,;\/&+\-–]|và|\s)\s*)*\d{1,2})((?:\s*(?:sau|từ|tu|đến|den|trước|truoc|tới|toi)\s*\d{1,2}\s*(?:[h:g.]\s*\d{0,2})?)*)/gi;
  let m; const phut = t => { const q = t.match(/(\d{1,2})\s*(?:[h:g.]\s*(\d{0,2}))?/); return q ? +q[1] * 60 + (+q[2] || 0) : null; };
  while ((m = re.exec(s))) {
    const cau = phanTichViTri_('x ' + m[2]).cau; if (!cau.length) continue;
    const a = (m[3].match(/(?:sau|từ|tu)\s*\d{1,2}\s*(?:[h:g.]\s*\d{0,2})?/i) || [])[0], b = (m[3].match(/(?:đến|den|trước|truoc|tới|toi)\s*\d{1,2}\s*(?:[h:g.]\s*\d{0,2})?/i) || [])[0];
    out.push({ cau, tu: a ? phut(a.replace(/^\D+/, '')) : null, den: b ? phut(b.replace(/^\D+/, '')) : null });
  }
  return out;
}
function timNVApi_(r, cau) {
  if (!P_('LICH_TRUC_KEY')) return null;
  const k = caPhieu_(r), g0 = khungGio_(r, ngayPhieu_(r)), t = new Date(g0 ? g0.tu : Date.now()), ph = t.getHours() * 60 + t.getMinutes();
  const trong = x => (x.tu == null || ph >= x.tu || (k.ca === 'C4' && ph < GIAO_CA[0] && x.tu > GIAO_CA[0])) && (x.den == null || ph < x.den);
  const all = (lichTrucMap_()[k.ngay + '|' + k.ca] || []).filter(trong), gc = all.filter(x => x.gc && x.cau.indexOf(cau) >= 0);
  if (gc.length) return { ten: gc[0].ten, vt: gc[0].vt, ca: k.ca, ngay: k.ngay };        // ghi chú nhận thêm cầu (đúng giờ) được ưu tiên hơn vị trí gốc
  // v32f: ca phụ đang trong giờ – C1 08:00–15:30 (ngày phiếu), C2 22:00–06:00 (sáng hôm sau thuộc ngày hôm trước)
  const map = lichTrucMap_(), ymd = d => Utilities.formatDate(d, TZ, 'yyyy-MM-dd'), phu = [];
  if (ph >= CA_PHU.C1[0] && ph < CA_PHU.C1[1]) phu.push([ymd(t), 'C1']);
  if (ph >= CA_PHU.C2[0]) phu.push([ymd(t), 'C2']); else if (ph < CA_PHU.C2[1]) phu.push([ymd(new Date(t.getTime() - 86400e3)), 'C2']);
  const ds = all.filter(x => !x.gc).map(x => Object.assign({ ca: k.ca, ngay: k.ngay }, x));   // v30: 12B → NV trực cầu 12
  phu.forEach(([n, c]) => (map[n + '|' + c] || []).filter(x => trong(x)).forEach(x => { if (!x.gc || x.cau.indexOf(cau) >= 0) ds.push(Object.assign({ ca: c, ngay: n }, x)); }));
  const nv = ds.find(x => x.cau[0] === cau) || ds.find(x => x.cau.indexOf(cau) >= 0);    // ai nhận cầu đó đầu tiên được ưu tiên
  return nv ? { ten: nv.ten, vt: nv.vt, ca: nv.ca, ngay: nv.ngay } : null;
}
/** v32c – Khoảng trống giao ca: lịch dán của ca trước vừa hết hạn (≤ BAN_GIAO_PHUT, mặc định 30'), ca mới chưa có lịch dán & API
 *  → tạm phân theo lịch ca trước, ghi rõ "ca trước – bàn giao". Đặt BAN_GIAO_PHUT = 0 để tắt. */
function timBanGiao_(cau, t) {
  const bg = (+(P_('BAN_GIAO_PHUT') || 30)) * 60e3; if (!(bg > 0)) return null;
  const ds = pcTay_(); if (ds.some(x => t >= x.tu && t < x.den)) return null;      // ca mới đã có lịch dán → không dùng lịch cũ
  if (!ds.some(x => x.den <= t && t < x.den + bg && Date.now() >= x.den)) return null;     // chỉ khi đã tới giờ giao ca (trước đó chờ lịch ca mới)
  const g = pcTim_(cau, t - bg); if (!g) return null;
  g.ca = g.ca + ' – ca trước, bàn giao'; g.banGiao = true; return g;
}
function datTuTN_(r) {
  if (String(P_('TU_TIEP_NHAN') || '1') === '0') return;
  try { const nv = timNVViTri_(r); if (nv) TU_TN_.push(Object.assign({ id: r[0] }, nv)); }
  catch (e) { console.error('Lịch trực: ' + e); }
}
function xuLyTuTN_() {
  const ds = TU_TN_.splice(0);
  ds.forEach(x => {
    try {
      const kq = confirm_(x.id, x.ten, 'Đã tiếp nhận', null, '', x.ten, { auto: x.nguon === 'tay' ? 'phân công tay ' + x.ca : x.ca + ' ' + x.ngay.slice(8) + '/' + x.ngay.slice(5, 7) });
      if (x.thuLai && kq && kq.ok) sendNoiBo_('🤖 ' + x.id + ' · vị trí ' + pad2_(x.cau) + ': đã TỰ TIẾP NHẬN ' + (x.nguon === 'tay' ? 'theo phân công tay (' + x.ca + ')' : 'theo lịch trực ' + x.ca) + ' – phân công ' + x.ten + '. Trực Đội không cần bấm link tiếp nhận phiếu này.');
      console.log('Tự tiếp nhận ' + x.id + ' → ' + x.ten + ': ' + JSON.stringify(kq));
    } catch (e) { console.error('Tự tiếp nhận ' + x.id + ': ' + e); }
  });
}
function xemLichTruc() {
  const map = lichTrucMap_(), d = new Date(), ph = d.getHours() * 60 + d.getMinutes(), k = { ca: ph >= GIAO_CA[0] && ph < GIAO_CA[1] ? 'C3' : 'C4', ngay: Utilities.formatDate(ph < GIAO_CA[0] ? new Date(d - 86400e3) : d, TZ, 'yyyy-MM-dd') };
  Object.keys(map).sort().forEach(key => console.log(key + ': ' + map[key].map(x => x.ten + ' [' + x.cau.join(',') + ']').join(' · ')));
  console.log('Ca hiện tại: ' + k.ca + ' ' + k.ngay);
}


/* ======================= 19. PHÂN CÔNG TAY · THỬ PHÂN LẠI · NHẮC LẬP LỊCH (v31 – 30/12/2026) ======================= */
/**
 * LỚP 1 – thuPhanLai_(): mỗi 5 phút, phiếu "Chờ tiếp nhận" chưa quá giờ cấp, không cảnh báo/trùng, không đang xếp hàng đợi
 *   → thử phân lại theo lịch (phân công tay ưu tiên, rồi API lịch trực). Phân được → tự tiếp nhận + báo CA2A 1 dòng.
 * LỚP 2 – nhacLapLich_(): 07:00 & 07:20 (ca C3), 19:00 & 19:20 (ca C4) kiểm tra ca sắp tới đã đủ người cho các cầu T2 chưa
 *   (API + phân công tay). Thiếu → nhắc NHÓM CA2 kèm danh sách cầu thiếu + link dán phân công.
 * LỚP 3 – Trực Đội dán lịch đêm / sáng / lịch tay vào app (tab Tiếp nhận YC → 📋 Phân công vị trí trong ca, link #pc):
 *   sheet PHAN_CONG_TAY lưu tên, cầu, khung giờ; trong khung giờ đó được ưu tiên hơn API.
 */
const PC_SHEET = 'PHAN_CONG_TAY', PC_HEADERS = ['ID', 'Nhập lúc', 'Người nhập', 'Từ', 'Đến', 'Ca', 'Tên', 'Cầu', 'Nguyên văn', 'Hiệu lực', 'Đ/S', 'Hỗ trợ', 'Bản gốc'];
function pcSheet_() {
  const ss = getSheet_().getParent(); let sh = ss.getSheetByName(PC_SHEET);
  if (!sh) { sh = ss.insertSheet(PC_SHEET); sh.appendRow(PC_HEADERS); sh.setFrozenRows(1); }
  else if (sh.getRange(1, 13).getValue() !== 'Bản gốc') sh.getRange(1, 11, 1, 3).setValues([['Đ/S', 'Hỗ trợ', 'Bản gốc']]);   // v32/v32b/v32c
  return sh;
}
const CAU_SO_ = CAU_T2.filter(c => c !== VT_12B);
/** Đọc đoạn phân công dán từ Zalo / lịch tay. Mỗi người: "Tên … số cầu"; "14-20" = dải cầu 14→20; dòng có "00:00–04:00" đổi khung giờ cho các dòng sau. */
function pcPhanTich_(text, tu, den) {
  const out = [], loi = []; let khTu = tu, khDen = den, cheDo = '';   // v32: cheDo = 'Đ' (trực đêm) | 'S' (trực sáng) | ''
  const gioMs = (h, m, ref) => { const d = new Date(ref); d.setHours(+h, +(m || 0), 0, 0); let t = d.getTime(); if (t < tu - 3600e3) t += 86400e3; return t; };
  String(text || '').split(/\r?\n/).forEach(raw => {
    let line = raw.replace(/^[\s\-•·*▪✅👉🔹🔸+]+/u, '').trim(); if (!line) return;
    if (/^(ghi chú|lưu ý|note|chú ý|lịch|bảng|phân công|phân lịch|danh sách)/i.test(line) && !/^(lịch|phân công)\s*(đêm|sáng|đ|s)\s*[:\-–]/i.test(line)) return;   // tiêu đề, ghi chú: bỏ qua
    const td = line.match(/^(?:\*|#|ca\s*)?\s*(trực\s*)?(đêm|dem|sáng|sang|đ|s)\s*(?:\(.*?\))?\s*[:\-–]?\s*/i);     // tiêu đề / tiền tố "ĐÊM:", "Sáng –", "Đ:", "S:"
    if (td && (/^(đêm|dem|sáng|sang)$/i.test(td[2]) || /[:\-–]/.test(td[0]))) {
      cheDo = /^(đ|đêm|dem)$/i.test(td[2]) ? 'Đ' : 'S'; line = line.slice(td[0].length).trim(); if (!line) return;
    }                                   // dòng ghi chú: bỏ qua
    line = line.replace(/\b(?:[0-2]?\d|3[01])\/(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2}\b/g, ' ');   // v32a: chỉ bỏ ngày đủ dd/mm/yyyy – '20/21/22' là số cầu                                // bỏ ngày dd/mm/yyyy
    if (/(phân công|lịch|ngày|đêm|sáng|tối|\bca\b|kíp)/i.test(line) && !/(cầu|vị trí|\bvt\b)\s*\d/i.test(line)) line = line.replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ');   // tiêu đề "ca đêm 30/12" 
    const tm = line.match(/(\d{1,2})\s*[:hg.]\s*(\d{2})?\s*(?:-|–|—|đến|den|→|>)\s*(\d{1,2})\s*[:hg.]?\s*(\d{2})?/i);
    if (tm && +tm[1] < 24 && +tm[3] < 24) {
      khTu = gioMs(tm[1], tm[2], tu); khDen = gioMs(tm[3], tm[4], khTu); if (khDen <= khTu) khDen += 86400e3;
      line = line.replace(tm[0], ' ').replace(/^[\s:,.·|\-]+/, '');
    }
    let hoTro = [];                                                  // v32b: "16(hỗ trợ 02-19)" → chính cầu 16, hỗ trợ 02→19 (chỉ dùng khi cầu đó không có người chính)
    line = line.replace(/\(\s*(?:hỗ trợ|ho tro|hỗ trợ cầu|ht)\s*([^)]*)\)/i, (x, g) => {
      String(g).replace(/(\d{1,2})\s*[\-–]\s*(\d{1,2})/g, (y, a, b) => { CAU_SO_.forEach(c => { if (c >= +a && c <= +b && hoTro.indexOf(c) < 0) hoTro.push(c); }); return ' '; })
        .replace(/\d{1,2}/g, n => { if (CAU_SO_.indexOf(+n) >= 0 && hoTro.indexOf(+n) < 0) hoTro.push(+n); return ''; });
      return ' ';
    }).replace(/^\s*\d{1,2}\s*[.)]\s*(?=[A-Za-zÀ-ỹĐđ])/, '');        // bỏ số thứ tự "1." "2)"
    const re = /([^\d\n·|;,:()\[\]]*?[A-Za-zÀ-ỹĐđ][^\d\n·|;,:()\[\]]*?)\s*[:\-–(]?\s*((?:\d{1,2}\s*[AaBb]?\s*(?:[,;\/&+\-–]|và|\s)\s*)*\d{1,2}\s*[AaBb]?)(?![\d:hg])/g;
    let m, co = false;
    while ((m = re.exec(line))) {
      const ten = m[1].replace(/(^|\s)(cầu|cau|trực|truc|vị trí|vi tri|vt|từ|tu|đến|den|ca|kíp|kip|c[1-4]|k[1-3]|và)(?=\s|$)/gi, ' ').replace(/[^A-Za-zÀ-ỹĐđ\s]/g, ' ')
        .replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).map(w => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1)).join(' ');
      if (!ten || ten.length < 2) continue;
      const cau = [], them = n => { if (cau.indexOf(n) < 0) cau.push(n); };
      const conLai = m[2].replace(/(\d{1,2})\s*[\-–]\s*(\d{1,2})(?!\s*[AaBb])/g, (x, a, b) => { a = +a; b = +b; if (b > a) { CAU_SO_.forEach(c => { if (c >= a && c <= b) them(c); }); return ' '; } return ' ' + a + ' ' + b + ' '; });
      conLai.replace(/(\d{1,2})\s*([AaBb])?/g, (x, a, ab) => { a = +a; if (a === 12 && /b/i.test(ab || '')) them(VT_12B); else if (CAU_SO_.indexOf(a) >= 0) them(a); return ''; });
      if (!cau.length) { loi.push(raw.trim() + (/\b4[3-9]\b|T1/.test(m[2] + line) ? ' → cầu T1 – app phụ trợ chỉ áp dụng T2, bỏ qua' : ' → không có số cầu T2')); co = true; continue; }
      let ds = cheDo; const hau = line.slice(m.index + m[0].length).match(/^\s*\(?\s*(đêm|đ|sáng|s)\s*\)?(?![A-Za-zÀ-ỹ])/i);   // hậu tố "(Đ)" / "(S)" sau số cầu
      const tenTag = ten.match(/\s(Đ|S|Đêm|Sáng)$/); let tenX = ten;
      if (tenTag) { ds = /^Đ/.test(tenTag[1]) ? 'Đ' : 'S'; tenX = ten.slice(0, -tenTag[0].length); }
      if (hau) ds = /^đ/i.test(hau[1]) ? 'Đ' : 'S';
      out.push({ ten: tenX, cau, tu: khTu, den: khDen, nv: raw.trim(), ds, hoTro: hoTro.filter(c => cau.indexOf(c) < 0) }); hoTro = []; co = true;
    }
    if (!co && /[A-Za-zÀ-ỹ]/.test(line) && /\d/.test(line)) loi.push(raw.trim() + ' → không đọc được tên + cầu');
  });
  const thieu = CAU_SO_.filter(c => !out.some(x => x.cau.indexOf(c) >= 0 || (x.hoTro || []).indexOf(c) >= 0));
  return { ds: out, loi, thieu };
}
const hmd_ = t => Utilities.formatDate(new Date(t), TZ, 'HH:mm dd/MM');
function pcKhung_(d) {
  const now = new Date(), ph = now.getHours() * 60 + now.getMinutes();
  let tu = d.tu ? new Date(d.tu).getTime() : now.getTime(), den;
  if (d.den) den = new Date(d.den).getTime();
  else { const x = new Date(now); if (ph < GIAO_CA[0]) x.setHours(7, 30, 0, 0); else if (ph < GIAO_CA[1]) x.setHours(19, 30, 0, 0); else { x.setDate(x.getDate() + 1); x.setHours(7, 30, 0, 0); } den = x.getTime(); }
  if (!(den > tu)) throw new Error('Khung giờ không hợp lệ (Đến phải sau Từ)');
  return { tu, den };
}
function pcXem_(d) {
  try { const k = pcKhung_(d), p = pcPhanTich_(d.text, k.tu, k.den);
    return { ok: true, tu: k.tu, den: k.den, ds: p.ds.map(x => ({ ten: x.ten, ds: x.ds || '', cau: x.cau.map(pad2_), hoTro: (x.hoTro || []).map(pad2_), tu: hmd_(x.tu), den: hmd_(x.den) })), loi: p.loi, thieu: p.thieu.map(pad2_) };
  } catch (e) { return { ok: false, error: e.message }; }
}
function pcLuu_(d) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const k = pcKhung_(d), p = pcPhanTich_(d.text, k.tu, k.den); if (!p.ds.length) return { ok: false, error: 'Không đọc được người nào – kiểm tra lại đoạn dán (mỗi người: tên + số cầu).' };
    const sh = pcSheet_(), n = sh.getLastRow() - 1, tuMin = Math.min.apply(null, p.ds.map(x => x.tu)), denMax = Math.max.apply(null, p.ds.map(x => x.den));
    if (n > 0) { const v = sh.getRange(2, 1, n, PC_HEADERS.length).getValues();      // bản mới thay bản cũ trùng khung giờ
      v.forEach((r, i) => { if (r[9] === 'Có' && new Date(r[3]).getTime() < denMax && new Date(r[4]).getTime() > tuMin) sh.getRange(i + 2, 10).setValue('Thay bởi bản ' + hmd_(Date.now())); }); }
    const id = 'PC' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Utilities.getUuid().slice(0, 4), ca = (h => h >= GIAO_CA[0] && h < GIAO_CA[1] ? 'C3' : 'C4')(new Date(tuMin).getHours() * 60 + new Date(tuMin).getMinutes());
    sh.getRange(sh.getLastRow() + 1, 1, p.ds.length, PC_HEADERS.length).setValues(p.ds.map((x, i) =>
      [id, new Date(), String(d.nguoi || '').trim(), new Date(x.tu), new Date(x.den), ca, x.ten, x.cau.map(pad2_).join(','), x.nv, 'Có', x.ds || '', (x.hoTro || []).map(pad2_).join(','), i === 0 ? String(d.text || '').slice(0, 45000) : '']));   // v32c: bản gốc để Sửa
    CacheService.getScriptCache().remove('PC_TAY');
    const m = new ZMsg_(); m.add('📋 ĐÃ CẬP NHẬT PHÂN CÔNG VỊ TRÍ ' + hmd_(tuMin) + ' → ' + hmd_(denMax), ['b']).add(d.nguoi ? ' (' + d.nguoi + ')' : '');
    m.line().add(p.ds.map(x => x.ten + (x.ds ? ' (' + x.ds + ')' : '') + ' ' + x.cau.map(pad2_).join(',')).join(' · '));
    if (p.thieu.length) m.line().add('⚠️ Chưa có người: cầu ' + p.thieu.map(pad2_).join(', '), ['b', DO]);
    m.line().add('Phiếu trong khung giờ này tự tiếp nhận & phân công theo bảng trên.');
    try { sendNoiBo_(m); } catch (e) { }
  } finally { lock.releaseLock(); }
  try { thuPhanLai_(); xuLyTuTN_(); } catch (e) { console.error(e); }
  return Object.assign(pcXem_(d), { luu: true });
}
function pcTay_() {
  const c = CacheService.getScriptCache(), hit = c.get('PC_TAY'); if (hit) return JSON.parse(hit);
  const ss = getSheet_().getParent(), sh = ss.getSheetByName(PC_SHEET); if (!sh || sh.getLastRow() < 2) return [];
  const now = Date.now(), from = Math.max(2, sh.getLastRow() - 600);
  const ds = sh.getRange(from, 1, sh.getLastRow() - from + 1, PC_HEADERS.length).getValues()
    .filter(r => r[9] === 'Có' && new Date(r[4]).getTime() > now - 12 * 3600e3)
    .map(r => ({ id: r[0], tu: new Date(r[3]).getTime(), den: new Date(r[4]).getTime(), ca: r[5], ten: r[6], cau: String(r[7]).split(',').map(x => /12B/i.test(x) ? VT_12B : +x), nv: r[8], nguoi: r[2], ds: r[10] || '', hoTro: String(r[11] || '').split(',').filter(Boolean).map(x => +x), goc: r[12] || '' }));
  try { c.put('PC_TAY', JSON.stringify(ds), 300); } catch (e) { }
  return ds;
}
function pcTim_(cau, t) {
  const ds = pcTay_().filter(x => t >= x.tu && t < x.den);
  const chon = a => a.find(y => y.cau[0] === cau) || a.find(y => y.cau.indexOf(cau) >= 0);
  const ngay = Utilities.formatDate(new Date(t), TZ, 'yyyy-MM-dd');
  const nhom = k => { const a = ds.filter(y => y.ds === k); let c = chon(a);
    if (!c) { const h = a.find(y => (y.hoTro || []).indexOf(cau) >= 0); return h ? { ten: h.ten + ' (hỗ trợ)', nv: h.nv, ca: h.ca } : null; }     // v32a: nhiều người cùng cầu → người nhận cầu đó đầu tiên đứng trước
    const ten = [c.ten].concat(a.filter(y => y !== c && y.cau.indexOf(cau) >= 0).map(y => y.ten)).filter((v, i, z) => z.indexOf(v) === i);
    return { ten: ten.join(' + '), nv: c.nv, ca: c.ca }; };
  const d = nhom('Đ'), s = nhom('S');
  if (d && s && d.ten !== s.ten)        // v32: khoảng giao Đêm/Sáng không có giờ chuyển cụ thể → ghi cả 2 người
    return { ten: d.ten + ' (Đ) / ' + s.ten + ' (S)', vt: 'Đ: ' + d.nv + ' | S: ' + s.nv, ca: d.ca, ngay, nguon: 'tay', ds2: { d: d.ten, s: s.ten } };
  if (d && s) return { ten: d.ten, vt: d.nv, ca: d.ca, ngay, nguon: 'tay' };   // cùng 1 người trực cả Đêm và Sáng
  const k0 = nhom('');                                                     // lịch không chia Đ/S
  if (k0) return { ten: k0.ten, vt: k0.nv, ca: k0.ca, ngay, nguon: 'tay' };
  const x = d || s, tag = d ? 'Đ' : 'S';
  return x ? { ten: x.ten + ' (' + tag + ')', vt: x.nv, ca: x.ca, ngay, nguon: 'tay' } : null;
}
function pcDs_() { const all = pcTay_(); return { ok: true, ds: all.filter(x => x.den > Date.now()).map(x => ({ id: x.id, ten: x.ten + (x.ds ? ' (' + x.ds + ')' : ''), cau: x.cau.map(pad2_).join(','), tu: hmd_(x.tu), den: hmd_(x.den), denMs: x.den, nguoi: x.nguoi,
  goc: (all.find(y => y.id === x.id && y.goc) || {}).goc || '' })) }; }
function pcXoa_(d) {
  const sh = pcSheet_(), n = sh.getLastRow() - 1; if (n < 1) return { ok: true };
  const v = sh.getRange(2, 1, n, 1).getValues(); let k = 0;
  v.forEach((r, i) => { if (r[0] === d.id) { sh.getRange(i + 2, 10).setValue('Đã xóa ' + hmd_(Date.now()) + (d.nguoi ? ' – ' + d.nguoi : '')); k++; } });
  CacheService.getScriptCache().remove('PC_TAY'); return { ok: true, xoa: k };
}
/** LỚP 1: thử phân lại phiếu Chờ tiếp nhận (lịch có muộn) */
function thuPhanLai_() {
  if (String(P_('TU_TIEP_NHAN') || '1') === '0') return;
  const sh = getSheet_(), last = sh.getLastRow(); if (last < 2) return;
  const from = Math.max(2, last - 200), v = sh.getRange(from, 1, last - from + 1, HEADERS.length).getValues(), hd = docHD_(), now = Date.now();
  v.forEach(r => {
    if (!r[0] || r[C['Trạng thái']] !== 'Chờ tiếp nhận' || hd[r[0]] || TU_TN_.some(x => x.id === r[0])) return;
    const ls = String(r[C['Lịch sử']] || ''); if (/KIỂM TRA LẠI|TRÙNG|GỘP/i.test(ls)) return;
    const g = khungGio_(r, ngayPhieu_(r)); if (g ? g.den < now : !(r[1] instanceof Date && now - r[1].getTime() < 6 * 3600e3)) return;
    try { const nv = timNVViTri_(r); if (nv) TU_TN_.push(Object.assign({ id: r[0], thuLai: true, cau: r[C['Cầu']] }, nv)); } catch (e) { console.error(e); }
  });
}
/** LỚP 2: nhắc lập lịch trước giao ca – gửi NHÓM CA2 */
function nhacLapLich_(now) {
  const ph = now.getHours() * 60 + now.getMinutes(), moc = [[420, 'C3'], [440, 'C3'], [1140, 'C4'], [1160, 'C4']].find(x => ph >= x[0] && ph < x[0] + 10);
  if (!moc) return;
  const khoa = 'NHAC_LICH_' + Utilities.formatDate(now, TZ, 'yyyyMMdd') + '_' + moc[0];
  if (P_(khoa)) return;
  const tBD = new Date(now); tBD.setHours(moc[1] === 'C3' ? 7 : 19, 30, 0, 0); const t = tBD.getTime() + 5 * 60e3;
  const ngay = Utilities.formatDate(tBD, TZ, 'yyyy-MM-dd');
  let api = []; try { api = P_('LICH_TRUC_KEY') ? (lichTrucMap_()[ngay + '|' + moc[1]] || []) : []; } catch (e) { console.error(e); }
  const tay = pcTay_().filter(x => t >= x.tu && t < x.den);
  const co = c => api.some(x => x.cau.indexOf(c) >= 0) || tay.some(x => x.cau.indexOf(c) >= 0);
  const thieu = CAU_SO_.filter(c => !co(c));
  PropertiesService.getScriptProperties().setProperty(khoa, '1');
  if (!thieu.length) return;
  const m = new ZMsg_(), lan2 = moc[0] === 440 || moc[0] === 1160;
  m.add((lan2 ? '⏰ NHẮC LẦN 2 – ' : '⚠️ ') + 'LỊCH CA ' + moc[1] + ' (' + (moc[1] === 'C3' ? 'NGÀY' : 'ĐÊM') + ') ' + ngay.slice(8) + '/' + ngay.slice(5, 7) + ' CHƯA ĐỦ PHÂN CÔNG VỊ TRÍ', ['b', DO]);
  m.line().add(thieu.length === CAU_SO_.length ? 'Chưa có lịch ca này trên hệ thống lịch trực.' : 'Còn thiếu người tại cầu: ' + thieu.map(pad2_).join(', '));
  m.line().add('👉 Kíp trưởng cập nhật lịch trực trước ' + (moc[1] === 'C3' ? '07:30' : '19:30') + ', hoặc Trực Đội dán phân công vào app (Tiếp nhận YC → 📋 Phân công vị trí) để phiếu phụ trợ tự phân công: ', ['b']).add(appUrl_() + '#pc');
  try { sendZalo_(m, CA2_()); } catch (e) { console.error('Nhắc lập lịch CA2: ' + e); }
}

/** v32 – Chạy tay 1 lần: gửi link "mở máy nội bộ" vào nhóm CA2A (và CA2) để NV Đội CA bấm 1 lần là điện thoại hiện tab Tiếp nhận YC.
 *  Link chứa mã nội bộ – KHÔNG chuyển tiếp ra nhóm hãng. Đổi mã (STAFF_KEY) thì link cũ hết tác dụng, chạy lại hàm này. */
function guiLinkMoMayNoiBo() {
  const m = new ZMsg_(); m.add('📲 MỞ CHỨC NĂNG "TIẾP NHẬN YC" TRÊN ĐIỆN THOẠI', ['b']);
  m.line().add('Cán bộ, Trực Đội, kíp trưởng T2 bấm link dưới 1 lần (mở bằng trình duyệt/ứng dụng phụ trợ đã cài). Máy sẽ hiện tab ✅ Tiếp nhận YC và màn hình 📋 Phân công vị trí:');
  m.line().add(appUrl_() + '#st&nv=' + staffKey_());
  m.line().add('⚠️ Link nội bộ Đội CA – không chuyển tiếp ra ngoài.', ['b', DO]);
  const ok = sendNoiBo_(m); console.log('Đã gửi link mở máy nội bộ: ' + ok);
}


/* ======================= 21. CẢNH BÁO PCA KHI TRỜI LẠNH (v33 – 31/12/2026) =======================
 * Nhiệt độ môi trường < PCA_NGUONG (mặc định 15°C): PCA không chạy được máy nén, chỉ chạy quạt gió → báo hãng cân nhắc khi order khí.
 * Nguồn: (1) Trực Đội nhập tay nhiệt độ thực tế trong app (hiệu lực ND_GIO giờ, mặc định 6) → (2) dự báo Open-Meteo theo giờ tại Nội Bài.
 * Xét nhiệt độ THẤP NHẤT trong khung giờ cấp khí. Property: PCA_NGUONG, ND_TAY (do app ghi), ND_TAT = 1 để tắt cảnh báo. */
const ND_TOA_DO = { lat: 21.2187, lon: 105.8042 };   // Cảng HKQT Nội Bài
const pcaNguong_ = () => { const v = parseFloat(P_('PCA_NGUONG')); return isNaN(v) ? 15 : v; };
function nhietDoOpenMeteo_() {
  const c = CacheService.getScriptCache(), hit = c.get('ND_OM'); if (hit) return JSON.parse(hit);
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + ND_TOA_DO.lat + '&longitude=' + ND_TOA_DO.lon +
    '&hourly=temperature_2m&timezone=Asia%2FBangkok&past_days=1&forecast_days=3';
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Open-Meteo HTTP ' + res.getResponseCode());
  const js = JSON.parse(res.getContentText()), h = js.hourly || {}, o = {};
  (h.time || []).forEach((t, i) => { if (h.temperature_2m[i] != null) o[t] = h.temperature_2m[i]; });   // khóa 'yyyy-MM-ddTHH:00' giờ VN
  try { c.put('ND_OM', JSON.stringify(o), 1800); } catch (e) { }
  return o;
}
/** Nhiệt độ thấp nhất trong [tu, den] (Date). Trả {t, nguon} hoặc null */
function nhietDo_(tu, den) {
  if (String(P_('ND_TAT') || '') === '1') return null;
  const ms = v => { if (v instanceof Date) return v.getTime(); const x = String(v || ''); let m = x.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);   // v33a: nhận cả chuỗi giờ
    if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime(); m = x.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/);
    return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]).getTime() : null; };
  const a = ms(tu) || Date.now(), b0 = ms(den), b = b0 && b0 > a ? b0 : a;
  try { const m = JSON.parse(P_('ND_TAY') || 'null');
    if (m && a <= m.den && b >= m.luc && Date.now() <= m.den) return { t: m.t, nguon: 'nhập tay ' + Utilities.formatDate(new Date(m.luc), TZ, 'HH:mm dd/MM') + (m.nguoi ? ' – ' + m.nguoi : '') };
  } catch (e) { }
  // v33a: khung giờ bắt đầu trong vòng 2 giờ tới → nhiệt độ ĐO THỰC TẾ tại sân bay (METAR VVNB); phần sau 2 giờ → dự báo
  const now = Date.now(), moc = now + 2 * 3600e3; let me = null;
  if (a <= moc) { try { me = metarVVNB_(); } catch (e) { console.error('METAR: ' + e); } }
  let om = null, min = null; const duBao = (x, y) => { try { om = om || nhietDoOpenMeteo_(); } catch (e) { console.error('Open-Meteo: ' + e); return; }
    for (let t = Math.floor(x / 3600e3) * 3600e3; t <= y; t += 3600e3) { const v = om[Utilities.formatDate(new Date(t), TZ, "yyyy-MM-dd'T'HH:00")]; if (v != null && (min == null || v < min)) min = v; } };
  if (me) {
    if (b > moc) duBao(moc, b);
    const r = { t: me.t, nguon: 'đo tại sân bay Nội Bài – METAR ' + me.gio };
    if (min != null && min < me.t) return { t: Math.round(min * 10) / 10, nguon: 'dự báo thời tiết Open-Meteo (hiện đo ' + me.t + '°C – METAR ' + me.gio + ')' };
    return r;
  }
  duBao(a, b);
  return min == null ? null : { t: Math.round(min * 10) / 10, nguon: 'dự báo thời tiết Open-Meteo' };
}
/** v33a – Bản tin METAR sân bay Nội Bài (VVNB) – nhiệt độ đo thực tế, 30 phút/lần (aviationweather.gov). Bỏ nếu cũ quá 90 phút. */
function metarVVNB_() {
  const c = CacheService.getScriptCache(), hit = c.get('ND_METAR'); if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://aviationweather.gov/api/data/metar?ids=VVNB&format=json', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('METAR HTTP ' + res.getResponseCode());
  const x = (JSON.parse(res.getContentText() || '[]') || [])[0]; if (!x || x.temp == null || !x.obsTime) return null;
  const ms = x.obsTime * 1000; if (Date.now() - ms > 90 * 60e3) return null;
  const o = { t: +x.temp, gio: Utilities.formatDate(new Date(ms), TZ, 'HH:mm'), raw: x.rawOb || '' };
  try { c.put('ND_METAR', JSON.stringify(o), 600); } catch (e) { }
  return o;
}
function nhietDoAPI_(d) {
  try { const nd = nhietDo_(dt_(d.tu), dt_(d.den)); if (!nd) return { ok: true, t: null };
    return { ok: true, t: nd.t, nguon: nd.nguon, nguong: pcaNguong_(), lanh: nd.t < pcaNguong_() };
  } catch (e) { console.error('Nhiệt độ: ' + e); return { ok: true, t: null, loi: String(e.message || e) }; }
}
function ndTay_(d, nguoi) {
  const t = parseFloat(String(d.t).replace(',', '.')); if (isNaN(t) || t < -10 || t > 50) return { ok: false, error: 'Nhiệt độ không hợp lệ (−10…50°C).' };
  const gio = Math.min(12, Math.max(1, +d.gio || +(P_('ND_GIO') || 6))), luc = Date.now();
  PropertiesService.getScriptProperties().setProperty('ND_TAY', JSON.stringify({ t, luc, den: luc + gio * 3600e3, nguoi }));
  try { sendNoiBo_('🌡️ ' + nguoi + ' cập nhật nhiệt độ thực tế sân đỗ: ' + t + '°C (hiệu lực ' + gio + ' giờ)' + (t < pcaNguong_() ? ' – dưới ' + pcaNguong_() + '°C: phiếu PCA sẽ được cảnh báo chỉ chạy quạt gió.' : '.')); } catch (e) { }
  return { ok: true, t, den: Utilities.formatDate(new Date(luc + gio * 3600e3), TZ, 'HH:mm dd/MM') };
}
function ndXoa_(nguoi) { PropertiesService.getScriptProperties().deleteProperty('ND_TAY'); console.log('Xóa nhiệt độ nhập tay – ' + nguoi); return { ok: true }; }
/** Dòng cảnh báo cho bản tin (đọc từ Lịch sử phiếu) */
function lanhRow_(r) {
  const m = String(r[C['Lịch sử']] || '').match(/🌡️ (-?[\d.]+)°C \([^)]*\)[^\n]*/);
  return m ? '🌡️ ' + m[1] + '°C (dưới ' + pcaNguong_() + '°C) – PCA KHÔNG chạy máy nén, chỉ chạy QUẠT GIÓ' + (/đã xác nhận/.test(m[0]) ? ' · người gửi đã xác nhận vẫn yêu cầu' : '') : '';
}
/** Chạy tay: xem nhiệt độ đo thực tế (METAR) + dự báo 12 giờ tới */
function xemNhietDo() {
  try { const me = metarVVNB_(); console.log('METAR VVNB: ' + (me ? me.t + '°C lúc ' + me.gio + ' – ' + me.raw : 'không có / quá cũ')); } catch (e) { console.log('METAR lỗi: ' + e); } const om = nhietDoOpenMeteo_(); for (let k = 0; k < 12; k++) { const t = new Date(Date.now() + k * 3600e3), key = Utilities.formatDate(t, TZ, "yyyy-MM-dd'T'HH:00"); console.log(key + ' → ' + om[key] + '°C'); } }

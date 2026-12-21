// =====================================================================
// KanzlerTrack: stock overview + opname records for the 11 Kanzler Singles products.
// Add this as a NEW script file next to Code.gs (File + > Script, name it "Kanzler").
// It must sit BELOW Code.gs in the file list, because it adds its actions to API_FNS from Code.gs.
//
// KanzlerTrack tab (row 1 = headers, one product per row):
//   A Kode | B Nama Barang | C Nickname | D Warna | E Photo URL | F StokPas (PCS, formula)
//   G Adjustment (PCS, typed by hand) | H Catatan Adjustment | I Stok Final (PCS) = F + G
//   J PCS/BOX | K PCS/CTN | L CTN | M BOX | N PCS
// KanzlerOpname tab is created on the first save. Opname rows are a record only:
// they never change StokPas or the KanzlerTrack adjustment.
// =====================================================================
const KZ_TAB = 'KanzlerTrack';
const KZ_OP_TAB = 'KanzlerOpname';
const KZ_OP_HEAD = ['Timestamp', 'Email', 'Session', 'Kode', 'Nickname', 'Stok Sistem (PCS)',
  'Fisik CTN', 'Fisik BOX', 'Fisik PCS', 'Fisik Total (PCS)', 'Selisih (PCS)', 'Catatan'];

function kzNum_(v) {
  if (typeof v === 'number') return v;
  const n = Number(String(v || '').replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
}

function kzProducts_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(KZ_TAB);
  if (!sh) throw new Error('The ' + KZ_TAB + ' tab is missing.');
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 14).getValues().filter(r => String(r[0]).trim()).map(r => ({
    code: String(r[0]).trim(),
    name: String(r[1]),
    nick: String(r[2] || r[1]),
    color: String(r[3] || ''),
    photo: String(r[4] || ''),
    base: kzNum_(r[5]),
    adj: kzNum_(r[6]),
    adjNote: String(r[7] || ''),
    stock: kzNum_(r[8]),
    perBox: kzNum_(r[9]) || 12,
    perCtn: kzNum_(r[10]) || 120
  }));
}

function kzOpSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(KZ_OP_TAB);
  if (!sh) {
    sh = ss.insertSheet(KZ_OP_TAB);
    sh.getRange(1, 1, 1, KZ_OP_HEAD.length).setValues([KZ_OP_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function kzOpRows_(limit) {
  const sh = SpreadsheetApp.getActive().getSheetByName(KZ_OP_TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  const n = sh.getLastRow() - 1, take = Math.min(n, limit || 600);
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  return sh.getRange(sh.getLastRow() - take + 1, 1, take, KZ_OP_HEAD.length).getValues().map(r => ({
    ts: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd'T'HH:mm:ss") : String(r[0]),
    email: String(r[1]), session: String(r[2]), code: String(r[3]), nick: String(r[4]),
    sys: kzNum_(r[5]), ctn: kzNum_(r[6]), box: kzNum_(r[7]), pcs: kzNum_(r[8]),
    phys: kzNum_(r[9]), diff: kzNum_(r[10]), note: String(r[11] || '')
  })).reverse();   // newest first
}

// Everything the KanzlerTrack page needs in one call.
function getKanzler() {
  SpreadsheetApp.flush();
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  return {
    email: me_(),
    now: Utilities.formatDate(new Date(), tz, "yyyy-MM-dd'T'HH:mm:ss"),
    products: kzProducts_(),
    opnames: kzOpRows_(600)
  };
}

// lines: [{code, ctn, box, pcs}], note: text for the whole session (optional per line note too).
function saveOpname(lines, note) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('Nothing to save.');
  if (lines.length > 50) throw new Error('Too many lines.');
  const byCode = {};
  kzProducts_().forEach(p => { byCode[p.code] = p; });
  const now = new Date(), email = me_();
  const session = Utilities.formatDate(now, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyyMMdd-HHmmss');
  const rows = lines.map(l => {
    const p = byCode[String(l.code || '').trim()];
    if (!p) throw new Error('Unknown product ' + l.code + '.');
    const ctn = Math.max(0, Math.floor(kzNum_(l.ctn))), box = Math.max(0, Math.floor(kzNum_(l.box))),
      pcs = Math.max(0, Math.floor(kzNum_(l.pcs)));
    const phys = ctn * p.perCtn + box * p.perBox + pcs;
    const txt = String(l.note || note || '').slice(0, 300);
    return [now, email, session, p.code, p.nick, p.stock, ctn, box, pcs, phys, phys - p.stock, txt];
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = kzOpSheet_();
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, KZ_OP_HEAD.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return { saved: rows.length, session: session };
}

if (typeof API_FNS !== 'undefined') Object.assign(API_FNS, { getKanzler: getKanzler, saveOpname: saveOpname });

// Run once from the editor to check the setup (choose testKanzler, click Run, read the log).
function testKanzler() {
  const out = [];
  out.push('API_FNS has getKanzler: ' + (typeof API_FNS !== 'undefined' && API_FNS.getKanzler ? 'OK' : 'NO (move Kanzler.gs below Code.gs)'));
  try { out.push('KanzlerTrack products: ' + kzProducts_().length); } catch (e) { out.push('KanzlerTrack: ' + e.message); }
  Logger.log(out.join('\n'));
  return out.join('\n');
}

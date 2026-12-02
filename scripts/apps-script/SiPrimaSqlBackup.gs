// ============================================================
// SiPrima SQL Backup -> Google Drive
// ============================================================
// Backend SiPrima menjalankan cron job `backup_sql` lalu mengirim SQL
// harian ke web app ini. `doPost` menyimpannya ke Google Drive.
//
// Persiapan:
// 1. Deploy sebagai Web App:
//    - Eksekusi sebagai: saya (Anda)
//    - Siapa yang punya akses: Anyone atau Anyone with link
// 2. Salin URL Web App ke SiPrima -> Pengaturan -> "URL Web App Apps Script".
// 3. Jalankan pasangTrigger() sekali untuk backup harian (atau pasang trigger
//    manual memanggil jalankanSiPrima()).
//
// Cara kerja penuh (rekomendasi):
//   Trigger harian -> jalankanSiPrima() -> POST /api/cron/run/backup_sql
//   -> SiPrima membuat .sql -> POST ke URL Web App ini -> doPost simpan ke Drive.
// ============================================================

var FOLDER_NAME = 'SiPrima SQL Backup';
var APPSCRIPT_SECRET = '';        // kosongkan atau samakan dengan pengirim
var SIPRIMA_BASE_URL = 'https://www.asfrzn.web.id/siprima'; // ubah sesuai URL
var CRON_KEY = 'KUNCI_RAHASIA';   // kunci cron SiPrima (x-cron-key)
var JOB_NAME = 'backup_sql';
var TIMEZONE = 'Asia/Jakarta';

// ---- Web App endpoint: terima SQL dari SiPrima, simpan ke Drive ----
function doPost(e) {
  var payload = {};
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    payload = {};
  }

  if (APPSCRIPT_SECRET && payload.secret !== APPSCRIPT_SECRET) {
    return json_({ ok: false, error: 'secret salah' });
  }

  var sql = String(payload.sql || '');
  var tanggal = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  var filename = String(payload.filename || ('siprima-backup-' + tanggal + '.sql'));

  var folder = folderBackup_();
  var file = folder.createFile(filename, sql, MimeType.PLAIN_TEXT);

  return json_({
    ok: true,
    fileId: file.getId(),
    name: file.getName(),
    url: file.getUrl(),
    bytes: sql.length
  });
}

// ---- Trigger harian: panggil SiPrima cron backup_sql ----
function jalankanSiPrima() {
  var url = SIPRIMA_BASE_URL.replace(/\/+$/, '') + '/api/cron/run/' + JOB_NAME;
  var respons = UrlFetchApp.fetch(url, {
    method: 'post',
    headers: { 'x-cron-key': CRON_KEY },
    muteHttpExceptions: true
  });
  Logger.log(respons.getContentText());
  return respons.getContentText();
}

function pasangTrigger() {
  hapusTrigger();
  ScriptApp.newTrigger('jalankanSiPrima')
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .inTimezone(TIMEZONE)
    .create();
}

function hapusTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'jalankanSiPrima') ScriptApp.deleteTrigger(trigger);
  });
}

// ---- util ----
function folderBackup_() {
  var folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(FOLDER_NAME);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

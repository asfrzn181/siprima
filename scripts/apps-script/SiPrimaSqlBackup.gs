// ============================================================
// SiPrima SQL Backup -> Google Drive
// ============================================================
// Backend SiPrima menjalankan cron job `backup_sql` lalu mengirim SQL
// harian ke web app ini. `doPost` menyimpannya ke Google Drive.
//
// `doPost` (penerima) tidak butuh base. URL web app ini (appsScriptUrl)
// diisi di SiPrima -> Pengaturan, dan kunci cron `cron_api_keys`
// dibuat di SiPrima oleh admin (POST /api/cron/keys), bukan di env.
// Penjadwal opsional di bagian bawah memanggil SiPrima; SiPrima hanya
// menyediakan kunci API, eksekusi dijadwalkan di Apps Script.
//
// Deploy sebagai Web App:
//   - Eksekusi sebagai: saya (Anda)
//   - Siapa yang punya akses: Anyone atau Anyone with link
// Lalu salin URL Web App ke SiPrima -> Pengaturan -> "URL Web App Apps Script".
// ============================================================

var FOLDER_NAME = 'SiPrima SQL Backup';
var APPSCRIPT_SECRET = ''; // kosongkan atau samakan dengan `appsScriptSecret`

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
  var tanggal = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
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

// ============================================================
// Penjadwal (opsional) - model "SiPrima hanya menyediakan API key;
// eksekusi dilakukan dengan Apps Script".
// SiPrima tidak menjalankan scheduler sendiri; trigger di sini.
//
// Pakai: Apps Script -> Triggers -> + Add Trigger ->
//   fungsi `jalankanBackupSiPrima`, Time-driven, Day timer, jam (mis. 02:00).
//
// `SIPRIMA_BASE_URL` + `CRON_KEY` untuk MEMANGGIL SiPrima, TERPISAH dari
// `appsScriptUrl` di SiPrima -> Pengaturan (untuk menerima kiriman SiPrima)
// dan dari `APPSCRIPT_SECRET`. `doPost` tidak butuh base.
// ============================================================
var SIPRIMA_BASE_URL = 'https://www.asfrzn.web.id/siprima'; // base + BASE_PATH, tanpa /api
var CRON_KEY = ''; // kunci dari SiPrima -> menu Cron & Backup (allowedJobs incl backup_sql)
var CRON_KEY_HEADER = 'x-cron-key'; // sesuai CRON_API_KEY_HEADER SiPrima
var CRON_JOB = 'backup_sql';

function jalankanBackupSiPrima() {
  var base = String(SIPRIMA_BASE_URL || '').replace(/\/+$/, '');
  var url = base + '/api/cron/run/' + CRON_JOB;
  var headers = {};
  headers[CRON_KEY_HEADER] = String(CRON_KEY || '');
  try {
    var respons = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: headers,
      payload: '{}',
      muteHttpExceptions: true
    });
    var hasil = { status: respons.getResponseCode(), body: respons.getContentText().slice(0, 500) };
    Logger.log('jalankanBackupSiPrima ' + JSON.stringify(hasil));
    console.log('jalankanBackupSiPrima ' + JSON.stringify(hasil));
    return hasil;
  } catch (err) {
    var galat = { status: 0, error: String(err) };
    Logger.log('jalankanBackupSiPrima ' + JSON.stringify(galat));
    console.error('jalankanBackupSiPrima ' + JSON.stringify(galat));
    return galat;
  }
}

// ============================================================
// SiPrima SQL Backup -> Google Drive
// ============================================================
// Backend SiPrima menjalankan cron job `backup_sql` lalu mengirim SQL
// harian ke web app ini. `doPost` menyimpannya ke Google Drive.
//
// Tidak ada base URL SiPrima di sini. URL web app ini (appsScriptUrl)
// diisi di SiPrima -> Pengaturan, dan kunci cron `cron_api_keys`
// dibuat di SiPrima oleh SUPERADMIN (POST /api/cron/keys), bukan di env.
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

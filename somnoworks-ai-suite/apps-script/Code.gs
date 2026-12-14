/**
 * SomnoWorks Drive bridge (Google Apps Script)
 *
 * 1. doPost    - receives the HST PDFs and the PI file from the web app and files them in
 *                the "HST 2027" and "Physician Impression 2027" folders. It runs as the account
 *                that owns the folders, so no Google Cloud service account is needed.
 * 2. dailyReport - emails everything filed in the last 24 hours, with links, every morning.
 *
 * Script properties (Project Settings > Script properties):
 *   SECRET          shared secret; same value as APPS_SCRIPT_SECRET in Vercel
 *   HST_FOLDER_ID   Drive folder ID of "HST 2027"
 *   PI_FOLDER_ID    Drive folder ID of "Physician Impression 2027"
 *   REPORT_TO       comma-separated email addresses that receive the daily report
 */

var REPORT_TIMEZONE = 'America/New_York';
var REPORT_HOUR = 7; // Google runs the trigger some time between 7:00 and 8:00

function prop_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  if (!v) throw new Error('Missing script property: ' + name);
  return v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function doGet() {
  return json_({ ok: true, service: 'somnoworks-drive-bridge' });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.secret !== prop_('SECRET')) return json_({ ok: false, error: 'Unauthorized' });

    var saved = [];
    (body.files || []).forEach(function (f) {
      var folder = DriveApp.getFolderById(f.kind === 'PI' ? prop_('PI_FOLDER_ID') : prop_('HST_FOLDER_ID'));

      // Same name already in the folder (a patient re-run): move the old copy to Trash so the
      // folder never holds two files with one name. Trash keeps it recoverable for 30 days.
      var existing = folder.getFilesByName(f.name);
      while (existing.hasNext()) existing.next().setTrashed(true);

      var blob = Utilities.newBlob(Utilities.base64Decode(f.base64), f.mimeType, f.name);
      var file = folder.createFile(blob);
      if (f.note) file.setDescription(String(f.note).substring(0, 1000));
      saved.push({ kind: f.kind, name: file.getName(), id: file.getId(), url: file.getUrl() });
    });

    return json_({ ok: true, files: saved });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

// Files created in the folder since `since`.
function listRecent_(folderId, since) {
  var folder = DriveApp.getFolderById(folderId);
  var stamp = Utilities.formatDate(since, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
  var it = folder.searchFiles("modifiedDate > '" + stamp + "' and trashed = false");
  var out = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.getDateCreated().getTime() >= since.getTime()) {
      out.push({ name: f.getName(), url: f.getUrl(), note: f.getDescription() || '' });
    }
  }
  out.sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
  return out;
}

function section_(title, folderId, files) {
  var html = '<h3 style="margin:18px 0 6px">' + esc_(title) + ' (' + files.length + ')</h3>';
  if (!files.length) return html + '<p style="margin:0;color:#666">No new files.</p>';
  html += '<ul style="margin:0;padding-left:20px">';
  files.forEach(function (f) {
    html += '<li><a href="' + esc_(f.url) + '">' + esc_(f.name) + '</a>' +
      (f.note ? ' <span style="color:#b45309">' + esc_(f.note) + '</span>' : '') + '</li>';
  });
  return html + '</ul>';
}

function dailyReport() {
  var since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  var hstId = prop_('HST_FOLDER_ID');
  var piId = prop_('PI_FOLDER_ID');
  var hst = listRecent_(hstId, since);
  var pi = listRecent_(piId, since);

  var label = Utilities.formatDate(new Date(), REPORT_TIMEZONE, 'MMM d, yyyy');
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<h2 style="margin:0 0 4px">SomnoWorks daily HST / PI report</h2>' +
    '<p style="margin:0;color:#666">Files added in the last 24 hours, as of ' + esc_(label) + '</p>' +
    section_('HST files', hstId, hst) +
    section_('Physician Impressions', piId, pi) +
    '<p style="margin-top:20px">Folders: ' +
    '<a href="https://drive.google.com/drive/folders/' + hstId + '">HST 2027</a> | ' +
    '<a href="https://drive.google.com/drive/folders/' + piId + '">Physician Impression 2027</a></p>' +
    '</div>';

  MailApp.sendEmail({
    to: prop_('REPORT_TO'),
    subject: 'SomnoWorks daily HST / PI report - ' + label,
    htmlBody: html,
    name: 'SomnoWorks Reports'
  });
}

// Run once to schedule the daily report (safe to run again; it replaces the old trigger).
function createDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyReport') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyReport')
    .timeBased()
    .everyDays(1)
    .atHour(REPORT_HOUR)
    .inTimezone(REPORT_TIMEZONE)
    .create();
}

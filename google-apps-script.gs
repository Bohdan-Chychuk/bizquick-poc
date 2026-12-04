/**
 * BizQuick POC — приймач результатів тестів у Google Таблицю.
 *
 * Як підключити (≈3 хв):
 * 1. Створіть таблицю: https://sheets.new
 * 2. Розширення → Apps Script, видаліть усе в редакторі й вставте цей файл. Збережіть.
 * 3. Розгорнути (Deploy) → Нове розгортання → тип «Веб-застосунок».
 *    Виконувати від імені: Я. Доступ: Будь-хто (Anyone). → Розгорнути → надати дозволи.
 * 4. Скопіюйте URL веб-застосунку (…/exec) і вставте його в SHEET_URL у app.js.
 *
 * Кожен завершений тест додає рядок на аркуш «Результати».
 */
const SHEET_NAME = 'Результати';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    const data = JSON.parse(e.postData.contents);
    if (sh.getLastRow() === 0) {
      sh.appendRow(['Отримано'].concat(Object.keys(data)));
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold');
    }
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    Object.keys(data).forEach(function (k) {
      if (head.indexOf(k) === -1) { head.push(k); sh.getRange(1, head.length).setValue(k).setFontWeight('bold'); }
    });
    sh.appendRow(head.map(function (h) { return h === 'Отримано' ? new Date() : (data[h] === undefined ? '' : data[h]); }));
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

// Перевірка в браузері: відкрийте URL веб-застосунку — має показати «BizQuick POC: приймач працює».
function doGet() {
  return ContentService.createTextOutput('BizQuick POC: приймач працює');
}

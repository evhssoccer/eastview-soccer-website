/**
 * "Update the website" checkbox and hourly timer for eastviewsoccer.com.
 *
 * Lives in its own project at script.google.com (not inside the spreadsheet, so people who can edit
 * the sheet can't see the token). Setup:
 *   1. Project Settings > Script Properties: add GITHUB_TOKEN. Never paste the token into this code.
 *   2. Run setup() once and approve the permissions. Run it again after changing the token.
 */
const SPREADSHEET_ID = "1YEPeg5J0KqniGK2BxQwy_Xz4RcbqVPrtz6qPiELAMhE";
const TAB = "Update Website";
const CHECKBOX = "A3";
const STATUS = "A5";
const WORKFLOW = "https://api.github.com/repos/evhssoccer/eastview-soccer-website/actions/workflows/deploy.yml";
const TIME_ZONE = "America/Chicago";
const FIRST_HOUR = 6; // hourly updates run from 6 AM until midnight
const WAIT_MINUTES = 5; // gives Google time to publish the latest edits

/** Run this once by hand. Starts a real update, which proves the token works. */
function setup() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  startUpdate_("setup test");
  ScriptApp.newTrigger("onCheckbox").forSpreadsheet(SPREADSHEET_ID).onEdit().create();
  ScriptApp.newTrigger("hourlyUpdate").timeBased().everyHours(1).create();
  console.log("All set. The checkbox and the hourly updates are on.");
}

/** Runs on every edit to the spreadsheet; only acts when the checkbox is ticked. */
function onCheckbox(e) {
  const sheet = e.range.getSheet();
  if (sheet.getName() !== TAB || e.range.getA1Notation() !== CHECKBOX) return;
  if (e.range.getValue() !== true) return;

  // Ticking again restarts the wait, so the newest edits are included.
  clearRequests_();
  ScriptApp.newTrigger("requestedUpdate").timeBased().after(WAIT_MINUTES * 60 * 1000).create();
  setStatus_("Requested " + now_() + ". The site should be updated in about 10 minutes.");
  e.range.setValue(false);
}

function requestedUpdate() {
  clearRequests_();
  startUpdate_("checkbox");
}

function hourlyUpdate() {
  const hour = Number(Utilities.formatDate(new Date(), TIME_ZONE, "H"));
  if (hour >= FIRST_HOUR) startUpdate_("hourly");
}

function startUpdate_(source) {
  const token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  if (!token) fail_("GITHUB_TOKEN is missing from Script Properties.");

  let res = call_(token, "post", "/dispatches", { ref: "main" });
  // GitHub switches off scheduled workflows after 60 days without a commit. Switch it back on.
  if (res.getResponseCode() === 422 && /disabled/i.test(res.getContentText())) {
    call_(token, "put", "/enable");
    res = call_(token, "post", "/dispatches", { ref: "main" });
  }

  const code = res.getResponseCode();
  if (code < 200 || code > 299) {
    const hint = [401, 403, 404].includes(code) ? " The GitHub token may have expired or lack the Actions permission." : "";
    fail_("GitHub answered " + code + "." + hint);
  }
  setStatus_("Last update started " + now_() + " (" + source + ").");
}

function call_(token, method, path, body) {
  const options = {
    method: method,
    headers: { Authorization: "Bearer " + token.trim(), Accept: "application/vnd.github+json" },
    muteHttpExceptions: true,
  };
  if (body) {
    options.contentType = "application/json";
    options.payload = JSON.stringify(body);
  }
  return UrlFetchApp.fetch(WORKFLOW + path, options);
}

function clearRequests_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "requestedUpdate")
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

function setStatus_(text) {
  SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(TAB).getRange(STATUS).setValue(text);
}

function fail_(reason) {
  setStatus_("Update didn't start " + now_() + ". " + reason);
  throw new Error(reason);
}

function now_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, "EEE M/d 'at' h:mm a");
}

// Popup Controller

const elUrl = document.getElementById('url');
const elIntervalMin = document.getElementById('intervalMin');
const elIntervalSec = document.getElementById('intervalSec');
const elClassName = document.getElementById('className');
const elNthChild = document.getElementById('nthChild');
const elSeekText = document.getElementById('seekText');
const elCondAbsent = document.getElementById('cond-absent');
const elCondPresent = document.getElementById('cond-present');
const elEnabled = document.getElementById('enabled');

const elHintDesc = document.getElementById('hint-desc');
const elStatusDot = document.getElementById('status-dot');
const elStatusText = document.getElementById('status-text');
const elCountdownText = document.getElementById('countdown-text');
const elAlarmBox = document.getElementById('alarm-box');
const elAlarmMsg = document.getElementById('alarm-msg');
const elResultValue = document.getElementById('result-value');

const btnSave = document.getElementById('btn-save');
const btnCheckNow = document.getElementById('btn-check-now');
const btnTestSound = document.getElementById('btn-test-sound');
const btnStopAlarm = document.getElementById('btn-stop-alarm');

let countdownInterval = null;
let nextCheckTimestamp = null;

// Helper: Escape HTML strings for safe innerHTML injection
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Helper: Format seconds to "X min Y sec"
function formatMinSecStyle(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  const padSec = secs < 10 ? `0${secs}` : `${secs}`;
  const padMin = mins < 10 ? `0${mins}` : `${mins}`;

  return `${padMin} min ${padSec} sec`;
}

function getSelectedCondition() {
  return elCondPresent.checked ? 'present' : 'absent';
}

function setSelectedCondition(val) {
  if (val === 'present') {
    elCondPresent.checked = true;
  } else {
    elCondAbsent.checked = true;
  }
}

function formatChildDescription(val) {
  const trimmed = (val !== undefined && val !== null) ? String(val).trim() : 'all';
  const lower = trimmed.toLowerCase();

  if (!trimmed || lower === 'all' || lower === '*' || lower === '0') {
    return 'all children';
  }

  const rangeMatch = trimmed.match(/^(\d+)\s*(?:-|–|\.\.|to|:)\s*(\d+)$/);
  if (rangeMatch) {
    return `children #${rangeMatch[1]} to #${rangeMatch[2]}`;
  }

  if (trimmed.includes(',') || trimmed.includes(' ')) {
    return `children [${trimmed}]`;
  }

  const singleNum = parseInt(trimmed, 10);
  if (!isNaN(singleNum)) {
    return `child #${singleNum}`;
  }

  return `child (${trimmed})`;
}

// Update rule hint text as user inputs or toggles
function updateHints() {
  const childDesc = formatChildDescription(elNthChild.value);
  const targetClass = elClassName.value.trim() || 'matching element';
  const seek = elSeekText.value.trim() || '...';
  const condition = getSelectedCondition();

  if (condition === 'absent') {
    elHintDesc.innerHTML = `If ${childDesc} of <code>${escapeHtml(targetClass)}</code> contains "<strong>${escapeHtml(seek)}</strong>", it stays <span class="highlight-silent">SILENT</span>. If not found (<span class="highlight-alarm">ABSENT</span>), it <span class="highlight-alarm">PLAYS LOUD ALARM</span>!`;
  } else {
    elHintDesc.innerHTML = `If ${childDesc} of <code>${escapeHtml(targetClass)}</code> contains "<strong>${escapeHtml(seek)}</strong>", it <span class="highlight-alarm">PLAYS LOUD ALARM</span> (<span class="highlight-silent">PRESENT</span>)! If not found, it stays <span class="highlight-silent">SILENT</span>.`;
  }
}

elNthChild.addEventListener('input', updateHints);
elClassName.addEventListener('input', updateHints);
elSeekText.addEventListener('input', updateHints);
elCondAbsent.addEventListener('change', updateHints);
elCondPresent.addEventListener('change', updateHints);

// Live countdown timer in min sec format
function startCountdown(nextCheckTime) {
  nextCheckTimestamp = nextCheckTime;
  if (countdownInterval) clearInterval(countdownInterval);

  function update() {
    if (!elEnabled.checked) {
      elCountdownText.textContent = 'Next check: Paused';
      return;
    }

    if (!nextCheckTimestamp) {
      elCountdownText.textContent = 'Next check: Waiting';
      return;
    }

    const remainingSec = Math.floor((nextCheckTimestamp - Date.now()) / 1000);
    if (remainingSec <= 0) {
      elCountdownText.textContent = 'Next check: Checking now...';
      return;
    }

    elCountdownText.textContent = `Next check: ${formatMinSecStyle(remainingSec)}`;
  }

  update();
  countdownInterval = setInterval(update, 1000);
}

// Load settings from storage
function loadData() {
  chrome.storage.local.get(null, data => {
    if (data.url !== undefined) elUrl.value = data.url;
    if (data.intervalMin !== undefined) elIntervalMin.value = data.intervalMin;
    if (data.intervalSec !== undefined) elIntervalSec.value = data.intervalSec;
    if (data.className !== undefined) elClassName.value = data.className;
    if (data.nthChild !== undefined) elNthChild.value = String(data.nthChild);
    if (data.seekText !== undefined) elSeekText.value = data.seekText;
    if (data.alertCondition !== undefined) setSelectedCondition(data.alertCondition);
    if (data.enabled !== undefined) elEnabled.checked = data.enabled;

    updateHints();

    const m = parseInt(elIntervalMin.value, 10) || 0;
    const s = parseInt(elIntervalSec.value, 10) || 0;
    const intervalDisplay = `${m} min ${s < 10 ? '0' + s : s} sec`;

    // Alarm banner
    if (data.isAlarming) {
      elAlarmBox.classList.remove('hidden');
      elStatusDot.className = 'status-dot alert';
      elStatusText.textContent = '🚨 LOUD ALARM ACTIVE!';

      const cond = data.alertCondition || 'absent';
      if (cond === 'present') {
        elAlarmMsg.textContent = `🚨 ALERT: Target text "${data.seekText || ''}" was DETECTED!`;
        elCountdownText.textContent = 'Text is PRESENT!';
      } else {
        elAlarmMsg.textContent = `🚨 ALERT: Target text "${data.seekText || ''}" is MISSING!`;
        elCountdownText.textContent = 'Text is ABSENT!';
      }
    } else {
      elAlarmBox.classList.add('hidden');
      if (data.enabled === false) {
        elStatusDot.className = 'status-dot off';
        elStatusText.textContent = 'Monitoring Paused';
        elCountdownText.textContent = 'Switch toggle to resume';
      } else {
        elStatusDot.className = 'status-dot';
        elStatusText.textContent = `Monitoring every ${intervalDisplay}`;
        startCountdown(data.nextCheckTime);
      }
    }

    if (data.lastCheckResult) {
      let timeAgo = '';
      if (data.lastCheckTime) {
        const secAgo = Math.floor((Date.now() - data.lastCheckTime) / 1000);
        timeAgo = `[${formatMinSecStyle(secAgo)} ago] `;
      }
      elResultValue.textContent = `${timeAgo}${data.lastCheckResult}`;
    }
  });
}

// Save settings
btnSave.addEventListener('click', () => {
  const m = Math.max(0, parseInt(elIntervalMin.value, 10) || 0);
  const s = Math.max(0, Math.min(59, parseInt(elIntervalSec.value, 10) || 0));

  // Ensure at least 5 seconds interval
  const totalSecs = Math.max(5, (m * 60) + s);
  const correctedM = Math.floor(totalSecs / 60);
  const correctedS = totalSecs % 60;

  elIntervalMin.value = correctedM;
  elIntervalSec.value = correctedS;

  let cleanedUrl = elUrl.value.trim();
  if (cleanedUrl && !/^https?:\/\//i.test(cleanedUrl)) {
    cleanedUrl = 'https://' + cleanedUrl;
    elUrl.value = cleanedUrl;
  }

  const settings = {
    url: cleanedUrl,
    intervalMin: correctedM,
    intervalSec: correctedS,
    className: elClassName.value.trim(),
    nthChild: elNthChild.value.trim() || 'all',
    seekText: elSeekText.value.trim(),
    alertCondition: getSelectedCondition(),
    enabled: elEnabled.checked
  };

  btnSave.textContent = 'Saving...';
  chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings }, () => {
    btnSave.textContent = 'Saved!';
    setTimeout(() => {
      btnSave.textContent = 'Save & Start Monitoring';
    }, 1500);
    loadData();
  });
});

// Master switch change
elEnabled.addEventListener('change', () => {
  const m = Math.max(0, parseInt(elIntervalMin.value, 10) || 0);
  const s = Math.max(0, Math.min(59, parseInt(elIntervalSec.value, 10) || 0));

  let cleanedUrl = elUrl.value.trim();
  if (cleanedUrl && !/^https?:\/\//i.test(cleanedUrl)) {
    cleanedUrl = 'https://' + cleanedUrl;
    elUrl.value = cleanedUrl;
  }

  const settings = {
    url: cleanedUrl,
    intervalMin: m,
    intervalSec: s,
    className: elClassName.value.trim(),
    nthChild: elNthChild.value.trim() || 'all',
    seekText: elSeekText.value.trim(),
    alertCondition: getSelectedCondition(),
    enabled: elEnabled.checked
  };

  chrome.storage.local.set({ enabled: elEnabled.checked }, () => {
    chrome.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      settings
    }, loadData);
  });
});

// Check Now
btnCheckNow.addEventListener('click', () => {
  btnCheckNow.disabled = true;
  btnCheckNow.textContent = 'Checking...';
  chrome.runtime.sendMessage({ type: 'RUN_CHECK' }, () => {
    setTimeout(() => {
      btnCheckNow.disabled = false;
      btnCheckNow.textContent = 'Check Now';
      loadData();
    }, 1200);
  });
});

// Test Sound
btnTestSound.addEventListener('click', () => {
  btnTestSound.textContent = 'Playing (3s)...';
  chrome.runtime.sendMessage({ type: 'TEST_SOUND' }, () => {
    setTimeout(() => {
      btnTestSound.textContent = 'Test Sound';
    }, 3000);
  });
});

// Stop Alarm
btnStopAlarm.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_ALARM' }, () => {
    elAlarmBox.classList.add('hidden');
    loadData();
  });
});

// Listen for storage changes in real time
chrome.storage.onChanged.addListener(loadData);

// Initialize
document.addEventListener('DOMContentLoaded', loadData);

// Popup Controller - Web Listener

const elUrl = document.getElementById('url');
const elIntervalMin = document.getElementById('intervalMin');
const elIntervalSec = document.getElementById('intervalSec');
const elTargetSelector = document.getElementById('targetSelector');

const elOccAll = document.getElementById('occ-all');
const elOccSingle = document.getElementById('occ-single');
const elOccRange = document.getElementById('occ-range');
const elSingleOccWrap = document.getElementById('single-occ-wrap');
const elRangeOccWrap = document.getElementById('range-occ-wrap');
const elOccurrenceSingle = document.getElementById('occurrenceSingle');
const elOccurrenceFrom = document.getElementById('occurrenceFrom');
const elOccurrenceTo = document.getElementById('occurrenceTo');
const elOccHelp = document.getElementById('occ-help');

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

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatMinSecStyle(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  const padSec = secs < 10 ? `0${secs}` : `${secs}`;
  const padMin = mins < 10 ? `0${mins}` : `${mins}`;
  return `${padMin} min ${padSec} sec`;
}

function getSelectedOccurrenceMode() {
  if (elOccRange.checked) return 'range';
  if (elOccSingle.checked) return 'single';
  return 'all';
}

function setSelectedOccurrenceMode(mode) {
  if (mode === 'range') {
    elOccRange.checked = true;
  } else if (mode === 'single') {
    elOccSingle.checked = true;
  } else {
    elOccAll.checked = true;
  }
  syncOccurrenceUI();
}

function syncOccurrenceUI() {
  if (elOccRange.checked) {
    elSingleOccWrap.classList.add('hidden');
    elRangeOccWrap.classList.remove('hidden');
    const from = elOccurrenceFrom.value || '1';
    const to = elOccurrenceTo.value || '5';
    elOccHelp.textContent = `Checks all children & text inside repetitions #${from} to #${to}`;
  } else if (elOccSingle.checked) {
    elSingleOccWrap.classList.remove('hidden');
    elRangeOccWrap.classList.add('hidden');
    const single = elOccurrenceSingle.value || '1';
    elOccHelp.textContent = `Checks all children & text inside repetition #${single} only`;
  } else {
    elSingleOccWrap.classList.add('hidden');
    elRangeOccWrap.classList.add('hidden');
    elOccHelp.textContent = 'Checks all children & text inside every matching repetition';
  }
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

function formatOccurrenceDescription() {
  if (elOccRange.checked) {
    const from = elOccurrenceFrom.value || '1';
    const to = elOccurrenceTo.value || '5';
    return `repetitions #${from} to #${to} (and all their children)`;
  }
  if (elOccSingle.checked) {
    const single = elOccurrenceSingle.value || '1';
    return `repetition #${single} (and all its children)`;
  }
  return 'all repetitions (and all their children)';
}

function updateHints() {
  const occDesc = formatOccurrenceDescription();
  const selector = elTargetSelector.value.trim() || 'target class/ID';
  const seek = elSeekText.value.trim() || '...';
  const condition = getSelectedCondition();

  if (condition === 'absent') {
    elHintDesc.innerHTML = `If ${occDesc} of <code>${escapeHtml(selector)}</code> contains "<strong>${escapeHtml(seek)}</strong>", it stays <span class="highlight-silent">SILENT</span>. If missing (<span class="highlight-alarm">ABSENT</span>), it <span class="highlight-alarm">PLAYS LOUD ALARM</span>!`;
  } else {
    elHintDesc.innerHTML = `If ${occDesc} of <code>${escapeHtml(selector)}</code> contains "<strong>${escapeHtml(seek)}</strong>", it <span class="highlight-alarm">PLAYS LOUD ALARM</span> (<span class="highlight-silent">PRESENT</span>)! If not found, it stays <span class="highlight-silent">SILENT</span>.`;
  }
}

// Event Listeners for Live Hint Updates
elOccAll.addEventListener('change', () => { syncOccurrenceUI(); updateHints(); });
elOccSingle.addEventListener('change', () => { syncOccurrenceUI(); updateHints(); });
elOccRange.addEventListener('change', () => { syncOccurrenceUI(); updateHints(); });
elOccurrenceSingle.addEventListener('input', () => { syncOccurrenceUI(); updateHints(); });
elOccurrenceFrom.addEventListener('input', () => { syncOccurrenceUI(); updateHints(); });
elOccurrenceTo.addEventListener('input', () => { syncOccurrenceUI(); updateHints(); });

elTargetSelector.addEventListener('input', updateHints);
elSeekText.addEventListener('input', updateHints);
elCondAbsent.addEventListener('change', updateHints);
elCondPresent.addEventListener('change', updateHints);

// Live Countdown Timer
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

// Load Data from Chrome Storage
function loadData() {
  chrome.storage.local.get(null, data => {
    if (data.url !== undefined) elUrl.value = data.url;
    if (data.intervalMin !== undefined) elIntervalMin.value = data.intervalMin;
    if (data.intervalSec !== undefined) elIntervalSec.value = data.intervalSec;

    // Support targetSelector (or fallback to older className)
    if (data.targetSelector !== undefined) {
      elTargetSelector.value = data.targetSelector;
    } else if (data.className !== undefined) {
      elTargetSelector.value = data.className;
    }

    // Repetition mode & numbers
    if (data.occurrenceMode !== undefined) {
      setSelectedOccurrenceMode(data.occurrenceMode);
      if (data.occurrenceSingle !== undefined) elOccurrenceSingle.value = data.occurrenceSingle;
      if (data.occurrenceFrom !== undefined) elOccurrenceFrom.value = data.occurrenceFrom;
      if (data.occurrenceTo !== undefined) elOccurrenceTo.value = data.occurrenceTo;
    } else if (data.nthChild !== undefined) {
      // Migrate older nthChild format
      const valStr = String(data.nthChild).trim();
      const rangeMatch = valStr.match(/^(\d+)\s*(?:-|–|\.\.|to|:)\s*(\d+)$/);
      if (rangeMatch) {
        setSelectedOccurrenceMode('range');
        elOccurrenceFrom.value = rangeMatch[1];
        elOccurrenceTo.value = rangeMatch[2];
      } else {
        const num = parseInt(valStr, 10);
        if (!isNaN(num) && num > 0 && valStr !== 'all' && valStr !== '*') {
          setSelectedOccurrenceMode('single');
          elOccurrenceSingle.value = num;
        } else {
          setSelectedOccurrenceMode('all');
        }
      }
    } else {
      setSelectedOccurrenceMode('all');
    }

    if (data.seekText !== undefined) elSeekText.value = data.seekText;
    if (data.alertCondition !== undefined) setSelectedCondition(data.alertCondition);
    if (data.enabled !== undefined) elEnabled.checked = data.enabled;

    updateHints();

    const m = parseInt(elIntervalMin.value, 10) || 0;
    const s = parseInt(elIntervalSec.value, 10) || 0;
    const intervalDisplay = `${m} min ${s < 10 ? '0' + s : s} sec`;

    // Active Alarm State
    if (data.isAlarming) {
      elAlarmBox.classList.remove('hidden');
      elStatusDot.className = 'status-dot alert';
      elStatusText.textContent = '🚨 LOUD ALARM ACTIVE!';

      const cond = data.alertCondition || 'absent';
      if (cond === 'present') {
        elAlarmMsg.textContent = `🚨 ALERT: Target text "${data.seekText || ''}" was DETECTED!`;
        elCountdownText.textContent = 'Slot is open (Text is PRESENT)!';
      } else {
        elAlarmMsg.textContent = `🚨 ALERT: Target text "${data.seekText || ''}" is MISSING!`;
        elCountdownText.textContent = 'Slot is open (Text is ABSENT)!';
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

    // Last Check Result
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

function collectFormSettings() {
  const m = Math.max(0, parseInt(elIntervalMin.value, 10) || 0);
  const s = Math.max(0, Math.min(59, parseInt(elIntervalSec.value, 10) || 0));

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

  const occMode = getSelectedOccurrenceMode();
  const occSingle = Math.max(1, parseInt(elOccurrenceSingle.value, 10) || 1);
  const occFrom = Math.max(1, parseInt(elOccurrenceFrom.value, 10) || 1);
  const occTo = Math.max(occFrom, parseInt(elOccurrenceTo.value, 10) || occFrom);

  return {
    url: cleanedUrl,
    intervalMin: correctedM,
    intervalSec: correctedS,
    targetSelector: elTargetSelector.value.trim(),
    occurrenceMode: occMode,
    occurrenceSingle: occSingle,
    occurrenceFrom: occFrom,
    occurrenceTo: occTo,
    seekText: elSeekText.value.trim(),
    alertCondition: getSelectedCondition(),
    enabled: elEnabled.checked
  };
}

// Save Settings Button
btnSave.addEventListener('click', () => {
  const settings = collectFormSettings();

  btnSave.textContent = 'Saving...';
  chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings }, () => {
    btnSave.textContent = 'Saved!';
    setTimeout(() => {
      btnSave.textContent = 'Save & Start Monitoring';
    }, 1500);
    loadData();
  });
});

// Master Enable Toggle Switch
elEnabled.addEventListener('change', () => {
  const settings = collectFormSettings();
  chrome.storage.local.set({ enabled: elEnabled.checked }, () => {
    chrome.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      settings
    }, loadData);
  });
});

// Check Now Button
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

// Test Sound Button
btnTestSound.addEventListener('click', () => {
  btnTestSound.textContent = 'Playing (3s)...';
  chrome.runtime.sendMessage({ type: 'TEST_SOUND' }, () => {
    setTimeout(() => {
      btnTestSound.textContent = 'Test Sound';
    }, 3000);
  });
});

// Stop Alarm Button
btnStopAlarm.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_ALARM' }, () => {
    elAlarmBox.classList.add('hidden');
    loadData();
  });
});

chrome.storage.onChanged.addListener(loadData);
document.addEventListener('DOMContentLoaded', loadData);

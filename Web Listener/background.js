// Background Service Worker - Web Listener

const ALARM_NAME = 'web_listener_alarm';

const DEFAULTS = {
  url: '',
  intervalMin: 1,
  intervalSec: 30,
  targetSelector: '',
  occurrenceMode: 'all',
  occurrenceSingle: 1,
  occurrenceFrom: 1,
  occurrenceTo: 5,
  seekText: '',
  alertCondition: 'absent', // 'absent' | 'present'
  enabled: true,
  isAlarming: false,
  lastCheckTime: null,
  nextCheckTime: null,
  lastCheckResult: 'Waiting for first check'
};

// Helper: Ensure offscreen document exists
async function ensureOffscreen() {
  if (chrome.offscreen && 'hasDocument' in chrome.offscreen) {
    if (await chrome.offscreen.hasDocument()) return;
  }
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK', 'DOM_PARSER'],
      justification: 'Play alarm audio and inspect webpage DOM'
    });
  } catch (e) {
    console.warn('Offscreen doc creation warning:', e);
  }
}

// Get saved settings
async function getSettings() {
  const data = await chrome.storage.local.get(null);
  return { ...DEFAULTS, ...data };
}

function getBadgeText(settings) {
  const m = parseInt(settings.intervalMin, 10) || 0;
  const s = parseInt(settings.intervalSec, 10) || 0;
  if (m > 0 && s > 0) return `${m}m${s}s`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

// Set up periodic alarm with min and sec
async function setupAlarm(intervalMin, intervalSec, enabled) {
  await chrome.alarms.clear(ALARM_NAME);
  if (!enabled) {
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#6B7280' });
    await chrome.storage.local.set({ nextCheckTime: null });
    return;
  }

  const mins = parseInt(intervalMin, 10) || 0;
  const secs = parseInt(intervalSec, 10) || 0;
  const totalSecs = Math.max(5, (mins * 60) + secs);
  const periodInMinutes = totalSecs / 60;

  chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: periodInMinutes,
    periodInMinutes: periodInMinutes
  });

  const nextCheck = Date.now() + totalSecs * 1000;
  await chrome.storage.local.set({ nextCheckTime: nextCheck });

  chrome.action.setBadgeText({ text: getBadgeText({ intervalMin: mins, intervalSec: secs }) });
  chrome.action.setBadgeBackgroundColor({ color: '#0F766E' });
}

// Execute check
async function executeCheck() {
  const settings = await getSettings();
  if (!settings.enabled) return;

  let targetUrl = (settings.url || '').trim();
  if (!targetUrl) {
    await chrome.storage.local.set({
      lastCheckTime: Date.now(),
      lastCheckResult: 'Please enter a Website URL.'
    });
    return;
  }

  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = 'https://' + targetUrl;
  }

  const cleanSeek = (settings.seekText || '').trim();
  if (!cleanSeek) {
    await chrome.storage.local.set({
      lastCheckTime: Date.now(),
      lastCheckResult: 'Please enter "Text to Seek".'
    });
    return;
  }

  const selector = (settings.targetSelector || settings.className || '').trim();

  try {
    const urlObj = new URL(targetUrl);
    urlObj.searchParams.set('_t', Date.now().toString());

    const res = await fetch(urlObj.toString(), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' }
    });

    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const html = await res.text();

    await ensureOffscreen();

    chrome.runtime.sendMessage({
      type: 'CHECK_HTML',
      html,
      targetSelector: selector,
      occurrenceMode: settings.occurrenceMode || 'all',
      occurrenceSingle: settings.occurrenceSingle || 1,
      occurrenceFrom: settings.occurrenceFrom || 1,
      occurrenceTo: settings.occurrenceTo || 5,
      seekText: cleanSeek
    }, async response => {
      const now = Date.now();

      if (!response) {
        await chrome.storage.local.set({
          lastCheckTime: now,
          lastCheckResult: 'Error parsing response from offscreen document.'
        });
        return;
      }

      if (response.error) {
        await chrome.storage.local.set({
          lastCheckTime: now,
          lastCheckResult: `Parse error: ${response.error}`
        });
        return;
      }

      const alertCondition = settings.alertCondition || 'absent';
      const textPresent = !!response.textPresent;

      // Condition: alarm when present OR alarm when absent
      const shouldAlarm = (alertCondition === 'present') ? textPresent : !textPresent;
      const totalSecs = Math.max(5, (parseInt(settings.intervalMin || 0, 10) * 60) + parseInt(settings.intervalSec || 0, 10));

      if (shouldAlarm) {
        // TRIGGER ALARM!
        const alertMsg = alertCondition === 'present'
          ? `Text "${cleanSeek}" was DETECTED in ${response.occurrenceSummary || 'target'}!`
          : `Text "${cleanSeek}" is MISSING from ${response.occurrenceSummary || 'target'}! Slot may be open!`;

        const detailedResult = alertCondition === 'present'
          ? `🚨 ALERT: "${cleanSeek}" was FOUND in Repetition #${response.matchedRepetitionIndex || '1'}! (${response.snippet})`
          : `🚨 ALERT: "${cleanSeek}" is MISSING! (Found: ${response.totalMatched} matching elements on page)`;

        console.log(`[Web Listener] 🚨 ${alertMsg}`);

        await chrome.storage.local.set({
          isAlarming: true,
          lastCheckTime: now,
          lastCheckResult: detailedResult
        });

        // Set badge
        chrome.action.setBadgeText({ text: 'ALERT' });
        chrome.action.setBadgeBackgroundColor({ color: '#DC2626' });

        // Play loud siren sound
        chrome.runtime.sendMessage({ type: 'START_ALARM' });

        // Show Desktop Notification
        chrome.notifications.create('web_listener_slot_alert', {
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: '🚨 Web Listener Alert!',
          message: `${alertMsg} Click to open website.`,
          priority: 2,
          requireInteraction: true
        });

        // Auto open target booking tab
        try {
          chrome.tabs.create({ url: targetUrl, active: true });
        } catch (_) {}

      } else {
        // CONDITION NOT MET -> REMAIN SILENT
        const silentMsg = alertCondition === 'present'
          ? `Silent: "${cleanSeek}" not found across ${response.occurrenceSummary || 'target'} (${response.totalMatched || 0} total found)`
          : `Silent: "${cleanSeek}" is present in ${response.occurrenceSummary || 'target'} (${response.snippet})`;

        console.log(`[Web Listener] Silent. Condition not met.`);

        await chrome.storage.local.set({
          isAlarming: false,
          lastCheckTime: now,
          nextCheckTime: now + totalSecs * 1000,
          lastCheckResult: silentMsg
        });

        chrome.action.setBadgeText({ text: getBadgeText(settings) });
        chrome.action.setBadgeBackgroundColor({ color: '#0F766E' });
      }
    });

  } catch (err) {
    console.error('Check failed:', err);
    await chrome.storage.local.set({
      lastCheckTime: Date.now(),
      lastCheckResult: `Network Error: ${err.message}`
    });
  }
}

// Stop alarm sound
async function stopAlarm() {
  await ensureOffscreen();
  chrome.runtime.sendMessage({ type: 'STOP_ALARM' });
  await chrome.storage.local.set({ isAlarming: false });
  const settings = await getSettings();
  chrome.action.setBadgeText({ text: getBadgeText(settings) });
  chrome.action.setBadgeBackgroundColor({ color: '#0F766E' });
}

// Notification click opens URL
chrome.notifications.onClicked.addListener(async () => {
  const settings = await getSettings();
  if (settings.url) {
    let targetUrl = settings.url.trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = 'https://' + targetUrl;
    }
    chrome.tabs.create({ url: targetUrl, active: true });
  }
});

// Periodic alarm handler
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) {
    executeCheck();
  }
});

// Install & startup setup
chrome.runtime.onInstalled.addListener(async () => {
  const settings = await getSettings();
  await setupAlarm(settings.intervalMin, settings.intervalSec, settings.enabled);
  executeCheck();
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await getSettings();
  await setupAlarm(settings.intervalMin, settings.intervalSec, settings.enabled);
});

// Messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SAVE_SETTINGS') {
    (async () => {
      await chrome.storage.local.set(message.settings);
      await setupAlarm(message.settings.intervalMin, message.settings.intervalSec, message.settings.enabled);
      sendResponse({ success: true });
    })();
    return true;
  }

  if (message.type === 'RUN_CHECK') {
    (async () => {
      await executeCheck();
      sendResponse({ success: true });
    })();
    return true;
  }

  if (message.type === 'STOP_ALARM') {
    (async () => {
      await stopAlarm();
      sendResponse({ success: true });
    })();
    return true;
  }

  if (message.type === 'TEST_SOUND') {
    (async () => {
      await ensureOffscreen();
      chrome.runtime.sendMessage({ type: 'TEST_SOUND', duration: 3000 });
      sendResponse({ success: true });
    })();
    return true;
  }
});

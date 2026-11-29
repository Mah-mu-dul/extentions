// Offscreen audio player and DOM inspector

let audioCtx = null;
let sirenInterval = null;
let activeOscillators = [];
const audioEl = document.getElementById('alarm-audio');

function getAudioContext() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function stopAlarm() {
  if (sirenInterval) {
    clearInterval(sirenInterval);
    sirenInterval = null;
  }
  activeOscillators.forEach(osc => {
    try {
      osc.stop();
      osc.disconnect();
    } catch (_) {}
  });
  activeOscillators = [];

  if (audioEl) {
    audioEl.pause();
    audioEl.currentTime = 0;
  }
}

function playLoudSiren() {
  stopAlarm();

  // 1. Play synthesized emergency siren (failsafe, works offline, loud)
  const ctx = getAudioContext();
  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(1.0, ctx.currentTime);
  gainNode.connect(ctx.destination);

  let high = false;

  function tone(freq) {
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, ctx.currentTime);

    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(freq * 1.5, ctx.currentTime);

    o1.connect(gainNode);
    o2.connect(gainNode);

    o1.start();
    o2.start();

    return [o1, o2];
  }

  activeOscillators = tone(880);

  sirenInterval = setInterval(() => {
    high = !high;
    const freq = high ? 1300 : 880;

    activeOscillators.forEach(osc => {
      try {
        osc.stop();
        osc.disconnect();
      } catch (_) {}
    });

    activeOscillators = tone(freq);
  }, 260);

  // 2. Also play audio element fallback
  try {
    audioEl.src = chrome.runtime.getURL('audio/alarm.wav');
    audioEl.volume = 1.0;
    audioEl.play().catch(() => {});
  } catch (_) {}
}

/**
 * Robustly finds target elements in doc using:
 * - Direct CSS selector
 * - Partial class name matching (case-insensitive substring)
 * - HTML tag matching
 * - ID matching
 * - Defaults to [doc.body] if selector is empty
 */
function findTargetElements(doc, inputSelector) {
  if (!inputSelector || !inputSelector.trim()) {
    return doc.body ? [doc.body] : [];
  }

  const raw = inputSelector.trim();

  // 1. Try standard CSS selector
  try {
    const directMatches = doc.querySelectorAll(raw);
    if (directMatches && directMatches.length > 0) {
      return Array.from(directMatches);
    }
  } catch (_) {
    // Fall through if raw has characters not valid as a pure selector
  }

  // 2. Partial class name matching (case-insensitive)
  // Strip leading dot if user supplied .my-class
  const cleanClass = raw.replace(/^\./, '').trim();
  const lowerClass = cleanClass.toLowerCase();

  if (cleanClass) {
    // Try CSS substring attribute selector [class*="..." i]
    try {
      const escaped = cleanClass.replace(/["\\]/g, '\\$&');
      const attrMatches = doc.querySelectorAll(`[class*="${escaped}" i]`);
      if (attrMatches && attrMatches.length > 0) {
        return Array.from(attrMatches);
      }
    } catch (_) {}

    // Fallback: traverse all elements to find partial class match
    const all = doc.querySelectorAll('*');
    const matched = [];
    for (const el of all) {
      const cls = el.getAttribute('class');
      if (cls && typeof cls === 'string' && cls.toLowerCase().includes(lowerClass)) {
        matched.push(el);
      }
    }
    if (matched.length > 0) {
      return matched;
    }
  }

  // 3. Try tag name
  try {
    const tagMatches = doc.querySelectorAll(raw.toLowerCase());
    if (tagMatches && tagMatches.length > 0) {
      return Array.from(tagMatches);
    }
  } catch (_) {}

  // 4. Try ID match
  const cleanId = raw.replace(/^#/, '').trim();
  const byId = doc.getElementById(cleanId);
  if (byId) {
    return [byId];
  }

  return [];
}

/**
 * Resolves child element(s) of an element based on nthChild configuration:
 * - "all" / "*" / empty: all direct children (or element itself if no children)
 * - Single number ("2"): child at index 1
 * - Range ("1-4", "2..5", "2 to 5"): children between start and end inclusive
 * - Comma-separated ("1, 3, 5"): specific children
 */
function getTargetChildren(element, nthChildConfig) {
  if (!element) return [];

  const children = Array.from(element.children || []);

  // If the target element has no direct children, return the element itself
  if (children.length === 0) {
    return [element];
  }

  const config = (nthChildConfig !== undefined && nthChildConfig !== null)
    ? String(nthChildConfig).trim().toLowerCase()
    : 'all';

  // Check for "all" or "*" or empty or 0
  if (!config || config === 'all' || config === '*' || config === '0') {
    return children;
  }

  // Check for range: e.g. "2-5", "2..5", "2 to 5", "2:5"
  const rangeMatch = config.match(/^(\d+)\s*(?:-|–|\.\.|to|:)\s*(\d+)$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const min = Math.max(1, Math.min(start, end));
    const max = Math.max(start, end);

    const selected = [];
    for (let i = min; i <= max; i++) {
      const idx = i - 1; // 1-based to 0-based
      if (idx < children.length) {
        selected.push(children[idx]);
      }
    }
    return selected;
  }

  // Check for comma or space separated: e.g. "1, 3, 5" or "1 3 5"
  if (config.includes(',') || config.includes(' ')) {
    const parts = config.split(/[,\s]+/).map(p => parseInt(p, 10)).filter(n => !isNaN(n) && n > 0);
    if (parts.length > 0) {
      const selected = [];
      for (const n of parts) {
        const idx = n - 1;
        if (idx < children.length && !selected.includes(children[idx])) {
          selected.push(children[idx]);
        }
      }
      return selected;
    }
  }

  // Single number: e.g. "2"
  const singleNum = parseInt(config, 10);
  if (!isNaN(singleNum) && singleNum > 0) {
    const idx = singleNum - 1;
    if (idx < children.length) {
      return [children[idx]];
    }
    return [];
  }

  // Fallback: return all children
  return children;
}

// Inspect DOM
function checkHtmlContent({ html, className, nthChild, seekText }) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const elements = findTargetElements(doc, className);
    if (!elements || elements.length === 0) {
      return {
        foundElement: false,
        textPresent: false,
        childText: '',
        snippet: '',
        elementsCount: 0,
        message: `No elements matching "${className || 'page'}" found`
      };
    }

    const cleanSeekText = (seekText || '').trim();
    if (!cleanSeekText) {
      return {
        foundElement: true,
        textPresent: false,
        childText: '',
        snippet: '',
        elementsCount: elements.length,
        message: 'No seek text specified'
      };
    }

    // Normalization helper: lowercase, trim, collapse whitespace
    const norm = str => (str || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const normalizedSeekText = norm(cleanSeekText);

    let textPresent = false;
    let snippetText = '';
    let inspectedCount = 0;

    for (const el of elements) {
      const targets = getTargetChildren(el, nthChild);
      for (const target of targets) {
        inspectedCount++;
        const rawText = (target.textContent || '').trim();
        if (!rawText) continue;

        if (!snippetText) {
          snippetText = rawText.replace(/\s+/g, ' ').slice(0, 120);
        }

        const normalizedChildText = norm(rawText);
        if (normalizedChildText.includes(normalizedSeekText)) {
          textPresent = true;
          snippetText = rawText.replace(/\s+/g, ' ').slice(0, 120);
          break;
        }
      }
      if (textPresent) break;
    }

    return {
      foundElement: true,
      textPresent,
      childText: snippetText,
      snippet: snippetText,
      elementsCount: elements.length,
      inspectedChildrenCount: inspectedCount,
      message: textPresent
        ? `Text "${cleanSeekText}" was found`
        : `Text "${cleanSeekText}" was not found`
    };
  } catch (err) {
    return {
      foundElement: false,
      textPresent: false,
      childText: '',
      snippet: '',
      elementsCount: 0,
      error: err.message
    };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_ALARM') {
    playLoudSiren();
    sendResponse({ playing: true });
    return true;
  }

  if (message.type === 'STOP_ALARM') {
    stopAlarm();
    sendResponse({ playing: false });
    return true;
  }

  if (message.type === 'TEST_SOUND') {
    playLoudSiren();
    const duration = message.duration || 3000;
    setTimeout(() => {
      stopAlarm();
    }, duration);
    sendResponse({ playing: true });
    return true;
  }

  if (message.type === 'CHECK_HTML') {
    const result = checkHtmlContent(message);
    sendResponse(result);
    return true;
  }
});

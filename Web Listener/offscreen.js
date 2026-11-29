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
 * Finds target elements in doc using:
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
 * Parses range or single child config
 */
function parseChildRange(nthChildConfig) {
  const config = (nthChildConfig !== undefined && nthChildConfig !== null)
    ? String(nthChildConfig).trim().toLowerCase()
    : 'all';

  if (!config || config === 'all' || config === '*' || config === '0') {
    return { isAll: true };
  }

  const rangeMatch = config.match(/^(\d+)\s*(?:-|–|\.\.|to|:)\s*(\d+)$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const min = Math.max(1, Math.min(start, end));
    const max = Math.max(start, end);
    return { isRange: true, min, max };
  }

  const singleNum = parseInt(config, 10);
  if (!isNaN(singleNum) && singleNum > 0) {
    return { isSingle: true, min: singleNum, max: singleNum };
  }

  return { isAll: true };
}

/**
 * Collects all tags to inspect for a given element according to child targeting:
 * If 'all': inspects element and every single nested tag (<td />, <p />, <a />, <span />, etc.)
 * If range or single: selects the targeted children and collects each of them AND all their nested tags!
 */
function collectTagsToInspect(element, rangeInfo) {
  if (!element) return [];

  // If All: return element itself and ALL descendant tags (td, p, a, span, etc.)
  if (rangeInfo.isAll) {
    return [element, ...Array.from(element.querySelectorAll('*'))];
  }

  const { min, max } = rangeInfo;

  // Determine child collection
  let children = Array.from(element.children || []);

  // If container only has 1 child which has multiple children (e.g. div -> table -> tbody -> trs),
  // drill down to find the collection of rows/items
  let drill = element;
  while (drill.children && drill.children.length === 1 && !['tr', 'td', 'li', 'p', 'a'].includes(drill.tagName.toLowerCase())) {
    drill = drill.children[0];
    if (drill.children && drill.children.length > 1) {
      children = Array.from(drill.children);
      break;
    }
  }

  if (children.length === 0) {
    // If element has no children, inspect element and any descendants
    return [element, ...Array.from(element.querySelectorAll('*'))];
  }

  const selectedChildren = [];
  for (let i = min; i <= max; i++) {
    const idx = i - 1;
    if (idx < children.length) {
      selectedChildren.push(children[idx]);
    }
  }

  // Under EACH selected child (e.g. a tr, td, or card), collect all its nested tags (<td />, <p />, <a />, etc.)
  const resultTags = [];
  for (const child of selectedChildren) {
    resultTags.push(child);
    resultTags.push(...Array.from(child.querySelectorAll('*')));
  }

  return resultTags;
}

/**
 * Formats a clean snippet describing which tag and text was found
 */
function formatFoundSnippet(tag, text) {
  const tagName = tag.tagName.toLowerCase();
  const cleanText = (text || '').replace(/\s+/g, ' ').slice(0, 90);
  const href = tag.getAttribute('href');

  if (tagName === 'a' && href) {
    return `<a href="${href}"> "${cleanText}"`;
  }
  return `<${tagName}> "${cleanText}"`;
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

    const rangeInfo = parseChildRange(nthChild);

    // If multiple elements matched (e.g. 10 rows with class 'tr') and range was requested:
    // target elements can be sliced to the range, or each element can be inspected
    let targetElements = elements;
    if (elements.length > 1 && (rangeInfo.isRange || rangeInfo.isSingle)) {
      const rangedSlice = elements.slice(rangeInfo.min - 1, rangeInfo.max);
      if (rangedSlice.length > 0) {
        targetElements = rangedSlice;
      }
    }

    let textPresent = false;
    let snippetText = '';
    let inspectedTagsCount = 0;

    for (const el of targetElements) {
      // Collect target element/child and ALL nested tags (td, p, a links, span, etc.)
      const tagsToInspect = collectTagsToInspect(el, elements.length > 1 ? { isAll: true } : rangeInfo);

      for (const tag of tagsToInspect) {
        inspectedTagsCount++;

        // 1. Check direct textContent of this tag
        const rawText = (tag.textContent || '').trim();
        if (rawText) {
          if (!snippetText) {
            snippetText = formatFoundSnippet(tag, rawText);
          }

          const normalizedTagText = norm(rawText);
          if (normalizedTagText.includes(normalizedSeekText)) {
            textPresent = true;
            snippetText = formatFoundSnippet(tag, rawText);
            break;
          }
        }

        // 2. Also check attribute values (value, href, title, aria-label, alt)
        const attrValues = [
          tag.getAttribute('value'),
          tag.getAttribute('href'),
          tag.getAttribute('title'),
          tag.getAttribute('aria-label'),
          tag.getAttribute('alt')
        ].filter(Boolean);

        for (const attrVal of attrValues) {
          if (norm(attrVal).includes(normalizedSeekText)) {
            textPresent = true;
            snippetText = `<${tag.tagName.toLowerCase()}> [attr]: "${attrVal.slice(0, 80)}"`;
            break;
          }
        }

        if (textPresent) break;
      }

      if (textPresent) break;
    }

    return {
      foundElement: true,
      textPresent,
      childText: snippetText,
      snippet: snippetText,
      elementsCount: targetElements.length,
      inspectedTagsCount,
      message: textPresent
        ? `Text "${cleanSeekText}" was found in ${snippetText}`
        : `Text "${cleanSeekText}" was not found across ${inspectedTagsCount} inspected tags`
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

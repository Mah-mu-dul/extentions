// Offscreen Audio Player & Deep DOM Inspector - Web Listener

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

  // 1. Synthesized emergency alternating siren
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

  // 2. Audio element fallback
  try {
    audioEl.src = chrome.runtime.getURL('audio/alarm.wav');
    audioEl.volume = 1.0;
    audioEl.play().catch(() => {});
  } catch (_) {}
}

/**
 * Robustly finds all elements matching targetSelector by:
 * - Direct CSS selector (e.g. "div.card", "#slot-1", "table tr")
 * - Partial class name matching (e.g. "_card_", "card", "slot-box")
 * - ID matching (e.g. "#id" or "id")
 * - Tag name matching (e.g. "article", "tr", "div")
 */
function findMatchingElements(doc, targetSelector) {
  if (!targetSelector || !targetSelector.trim()) {
    return doc.body ? [doc.body] : [];
  }

  const raw = targetSelector.trim();

  // 1. Direct CSS Selector query
  try {
    const directMatches = doc.querySelectorAll(raw);
    if (directMatches && directMatches.length > 0) {
      return Array.from(directMatches);
    }
  } catch (_) {}

  // 2. Partial Class Name matching
  const cleanClass = raw.replace(/^\./, '').trim();
  const lowerClass = cleanClass.toLowerCase();

  if (cleanClass) {
    try {
      const escaped = cleanClass.replace(/["\\]/g, '\\$&');
      const attrMatches = doc.querySelectorAll(`[class*="${escaped}" i]`);
      if (attrMatches && attrMatches.length > 0) {
        return Array.from(attrMatches);
      }
    } catch (_) {}

    // Fallback iteration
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

  // 3. ID match
  const cleanId = raw.replace(/^#/, '').trim();
  const byId = doc.getElementById(cleanId);
  if (byId) return [byId];

  // 4. Tag match
  try {
    const tagMatches = doc.querySelectorAll(raw.toLowerCase());
    if (tagMatches && tagMatches.length > 0) {
      return Array.from(tagMatches);
    }
  } catch (_) {}

  return [];
}

/**
 * Deep inspection of HTML:
 * 1. Finds all matching repetitions of the class/ID/selector.
 * 2. Selects the targeted repetition(s) (all, single, or range).
 * 3. Treats ALL children of that repetition div as belonging to it.
 * 4. Inspects full textContent, every child tag's text, and attributes (aria-label, title, etc.).
 */
function checkHtmlContent({ html, targetSelector, occurrenceMode, occurrenceSingle, occurrenceFrom, occurrenceTo, seekText }) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const allMatched = findMatchingElements(doc, targetSelector);
    if (!allMatched || allMatched.length === 0) {
      return {
        foundElements: false,
        totalMatched: 0,
        textPresent: false,
        snippet: '',
        message: `No elements matching "${targetSelector || 'page'}" found on page.`
      };
    }

    const cleanSeek = (seekText || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!cleanSeek) {
      return {
        foundElements: true,
        totalMatched: allMatched.length,
        textPresent: false,
        snippet: '',
        message: 'No seek text specified.'
      };
    }

    // Determine targeted repetitions (1-based indices)
    let targetedElements = [];
    let occurrenceSummary = '';

    if (occurrenceMode === 'single') {
      const n = Math.max(1, parseInt(occurrenceSingle, 10) || 1);
      const idx = n - 1;
      if (idx < allMatched.length) {
        targetedElements = [{ el: allMatched[idx], index: n }];
        occurrenceSummary = `Repetition #${n} (of ${allMatched.length})`;
      } else {
        return {
          foundElements: true,
          totalMatched: allMatched.length,
          textPresent: false,
          snippet: '',
          message: `Requested repetition #${n}, but page only has ${allMatched.length} matching elements.`
        };
      }
    } else if (occurrenceMode === 'range') {
      const from = Math.max(1, parseInt(occurrenceFrom, 10) || 1);
      const to = Math.max(from, parseInt(occurrenceTo, 10) || from);
      const slice = [];
      for (let i = from; i <= to; i++) {
        const idx = i - 1;
        if (idx < allMatched.length) {
          slice.push({ el: allMatched[idx], index: i });
        }
      }
      if (slice.length === 0) {
        return {
          foundElements: true,
          totalMatched: allMatched.length,
          textPresent: false,
          snippet: '',
          message: `Requested range #${from}-#${to}, but page only has ${allMatched.length} matching elements.`
        };
      }
      targetedElements = slice;
      occurrenceSummary = `Repetitions #${from} to #${Math.min(to, allMatched.length)} (of ${allMatched.length})`;
    } else {
      // "all"
      targetedElements = allMatched.map((el, i) => ({ el, index: i + 1 }));
      occurrenceSummary = `All ${allMatched.length} repetitions`;
    }

    const norm = str => (str || '').toLowerCase().replace(/\s+/g, ' ').trim();

    let textPresent = false;
    let matchedSnippet = '';
    let matchedRepetitionIndex = null;
    let firstInspectedSnippet = '';

    // Inspect each targeted repetition
    for (const { el, index } of targetedElements) {
      // 1. Check full combined textContent of this repetition div
      const fullDivText = (el.textContent || '').trim();
      const normalizedFullText = norm(fullDivText);

      if (!firstInspectedSnippet && fullDivText) {
        firstInspectedSnippet = fullDivText.replace(/\s+/g, ' ').slice(0, 80);
      }

      let repFound = false;
      let tagDetail = '';

      if (normalizedFullText.includes(cleanSeek)) {
        repFound = true;
      }

      // 2. Check each child tag and its attributes inside this repetition
      const allTags = [el, ...Array.from(el.querySelectorAll('*'))];

      for (const tag of allTags) {
        const tagText = (tag.textContent || '').trim();
        const normTagText = norm(tagText);

        if (normTagText.includes(cleanSeek)) {
          repFound = true;
          tagDetail = `<${tag.tagName.toLowerCase()}> "${tagText.replace(/\s+/g, ' ').slice(0, 80)}"`;
          break;
        }

        const attrs = [
          tag.getAttribute('aria-label'),
          tag.getAttribute('title'),
          tag.getAttribute('alt'),
          tag.getAttribute('value'),
          tag.getAttribute('href')
        ].filter(Boolean);

        for (const attr of attrs) {
          if (norm(attr).includes(cleanSeek)) {
            repFound = true;
            tagDetail = `<${tag.tagName.toLowerCase()} [attr]> "${attr.slice(0, 80)}"`;
            break;
          }
        }
        if (repFound) break;
      }

      if (repFound) {
        textPresent = true;
        matchedRepetitionIndex = index;
        matchedSnippet = tagDetail || fullDivText.replace(/\s+/g, ' ').slice(0, 80);
        break;
      }
    }

    return {
      foundElements: true,
      totalMatched: allMatched.length,
      inspectedCount: targetedElements.length,
      occurrenceSummary,
      textPresent,
      matchedRepetitionIndex,
      snippet: matchedSnippet || firstInspectedSnippet || '',
      message: textPresent
        ? `"${seekText}" found in Repetition #${matchedRepetitionIndex} (${matchedSnippet})`
        : `"${seekText}" NOT found across ${occurrenceSummary}`
    };
  } catch (err) {
    return {
      foundElements: false,
      textPresent: false,
      snippet: '',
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

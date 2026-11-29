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
 * Finds all elements matching targetSelector:
 * - Direct CSS selector query
 * - Style attribute match (e.g. "background-color: white; color: #424242" or "background-color: white")
 * - Partial class name match (e.g. "_card_", "tablesorter")
 * - ID match (#id or id)
 * - Tag match (tr, article, div)
 * - Auto-expands table/tbody to rows (<tr>)
 */
function findMatchingElements(doc, targetSelector) {
  if (!targetSelector || !targetSelector.trim()) {
    return doc.body ? [doc.body] : [];
  }

  const raw = targetSelector.trim();
  const lower = raw.toLowerCase();

  // 1. Direct CSS Selector query
  try {
    const directMatches = doc.querySelectorAll(raw);
    if (directMatches && directMatches.length > 0) {
      let elements = Array.from(directMatches);
      // If single table or tbody matched, expand to its rows
      if (elements.length === 1) {
        const tag = elements[0].tagName.toLowerCase();
        if (tag === 'table' || tag === 'tbody') {
          const rows = Array.from(elements[0].querySelectorAll('tbody tr, tr')).filter(r => !r.classList.contains('head'));
          if (rows.length > 0) return rows;
        }
      }
      return elements;
    }
  } catch (_) {}

  const allElements = Array.from(doc.querySelectorAll('*'));

  // 2. Style attribute match (e.g. "background-color: white; color: #424242")
  const cleanStyle = lower.replace(/;\s*$/, '');
  const normCleanStyle = cleanStyle.replace(/\s*:\s*/g, ':').replace(/\s*;\s*/g, ';');

  const styleMatched = allElements.filter(el => {
    const styleAttr = (el.getAttribute('style') || '').toLowerCase();
    if (!styleAttr) return false;
    if (styleAttr.includes(cleanStyle)) return true;
    const normStyleAttr = styleAttr.replace(/\s*:\s*/g, ':').replace(/\s*;\s*/g, ';');
    return normStyleAttr.includes(normCleanStyle);
  });

  if (styleMatched.length > 0) {
    return styleMatched;
  }

  // 3. Partial Class Name matching
  const cleanClass = raw.replace(/^\./, '').trim().toLowerCase();
  if (cleanClass) {
    try {
      const escaped = cleanClass.replace(/["\\]/g, '\\$&');
      const attrMatches = doc.querySelectorAll(`[class*="${escaped}" i]`);
      if (attrMatches && attrMatches.length > 0) {
        return Array.from(attrMatches);
      }
    } catch (_) {}

    const classMatched = allElements.filter(el => {
      const cls = (el.getAttribute('class') || '').toLowerCase();
      return cls.includes(cleanClass);
    });
    if (classMatched.length > 0) {
      return classMatched;
    }
  }

  // 4. ID match
  const cleanId = raw.replace(/^#/, '').trim().toLowerCase();
  const byId = doc.getElementById(cleanId);
  if (byId) {
    const tag = byId.tagName.toLowerCase();
    if (tag === 'table' || tag === 'tbody') {
      const rows = Array.from(byId.querySelectorAll('tbody tr, tr')).filter(r => !r.classList.contains('head'));
      if (rows.length > 0) return rows;
    }
    return [byId];
  }

  const idMatched = allElements.filter(el => {
    const id = (el.getAttribute('id') || '').toLowerCase();
    return id.includes(cleanId);
  });
  if (idMatched.length > 0) {
    return idMatched;
  }

  // 5. Tag match
  try {
    const tagMatches = doc.querySelectorAll(raw.toLowerCase());
    if (tagMatches && tagMatches.length > 0) {
      return Array.from(tagMatches);
    }
  } catch (_) {}

  // 6. Generic attribute match
  const anyAttrMatched = allElements.filter(el => {
    return Array.from(el.attributes || []).some(attr => {
      return attr.value && attr.value.toLowerCase().includes(lower);
    });
  });
  if (anyAttrMatched.length > 0) {
    return anyAttrMatched;
  }

  return [];
}

/**
 * Checks if a repetition div/element or ANY of its children contains seekText.
 * Inspects:
 * - Full textContent of the element (includes all nested children text)
 * - Each individual tag text
 * - Attributes: title, aria-label, alt, value, href
 */
function checkRepetitionContainsText(el, cleanSeek) {
  const norm = s => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

  // 1. Full text of the repetition
  const fullText = (el.textContent || '').trim();
  if (norm(fullText).includes(cleanSeek)) {
    return {
      found: true,
      snippet: fullText.replace(/\s+/g, ' ').slice(0, 100)
    };
  }

  // 2. Check each child tag and its attributes
  const allTags = [el, ...Array.from(el.querySelectorAll('*'))];
  for (const tag of allTags) {
    const tagText = (tag.textContent || '').trim();
    if (norm(tagText).includes(cleanSeek)) {
      return {
        found: true,
        snippet: `<${tag.tagName.toLowerCase()}> "${tagText.replace(/\s+/g, ' ').slice(0, 80)}"`
      };
    }

    const attrs = [
      tag.getAttribute('title'),
      tag.getAttribute('aria-label'),
      tag.getAttribute('alt'),
      tag.getAttribute('value'),
      tag.getAttribute('href')
    ].filter(Boolean);

    for (const attr of attrs) {
      if (norm(attr).includes(cleanSeek)) {
        return {
          found: true,
          snippet: `<${tag.tagName.toLowerCase()} [${attr.slice(0, 50)}]>`
        };
      }
    }
  }

  return {
    found: false,
    snippet: fullText.replace(/\s+/g, ' ').slice(0, 80)
  };
}

/**
 * Deep inspection of HTML:
 * - If alertCondition is 'absent':
 *     ALARM if ANY repetition does NOT contain seekText!
 *     Silent only if ALL repetitions contain seekText.
 * - If alertCondition is 'present':
 *     ALARM if ANY repetition CONTAINS seekText!
 *     Silent only if NO repetition contains seekText.
 */
function checkHtmlContent({ html, targetSelector, occurrenceMode, occurrenceSingle, occurrenceFrom, occurrenceTo, seekText, alertCondition }) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const allMatched = findMatchingElements(doc, targetSelector);
    if (!allMatched || allMatched.length === 0) {
      return {
        foundElements: false,
        totalMatched: 0,
        shouldAlarm: false,
        snippet: '',
        message: `No elements matching "${targetSelector || 'page'}" found on page.`
      };
    }

    const cleanSeek = (seekText || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!cleanSeek) {
      return {
        foundElements: true,
        totalMatched: allMatched.length,
        shouldAlarm: false,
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
          shouldAlarm: false,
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
          shouldAlarm: false,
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

    // Inspect each targeted repetition
    const results = targetedElements.map(({ el, index }) => {
      const res = checkRepetitionContainsText(el, cleanSeek);
      return {
        index,
        hasText: res.found,
        snippet: res.snippet
      };
    });

    const cond = alertCondition || 'absent';
    let shouldAlarm = false;
    let triggeredRep = null;
    let resultMessage = '';

    if (cond === 'absent') {
      // ALARM if ANY repetition is missing the text (i.e. at least one repetition does not have it)
      const missingReps = results.filter(r => !r.hasText);
      if (missingReps.length > 0) {
        shouldAlarm = true;
        triggeredRep = missingReps[0];
        resultMessage = `🚨 ALERT: "${seekText}" is MISSING from Repetition / Row #${triggeredRep.index}! Slot is OPEN!`;
      } else {
        shouldAlarm = false;
        resultMessage = `Silent: All ${results.length} rows/repetitions contain "${seekText}".`;
      }
    } else {
      // ALARM if ANY repetition CONTAINS the text
      const foundReps = results.filter(r => r.hasText);
      if (foundReps.length > 0) {
        shouldAlarm = true;
        triggeredRep = foundReps[0];
        resultMessage = `🚨 ALERT: "${seekText}" was FOUND in Repetition / Row #${triggeredRep.index}! Slot is OPEN!`;
      } else {
        shouldAlarm = false;
        resultMessage = `Silent: "${seekText}" not found in any of the ${results.length} rows/repetitions.`;
      }
    }

    return {
      foundElements: true,
      totalMatched: allMatched.length,
      inspectedCount: targetedElements.length,
      occurrenceSummary,
      shouldAlarm,
      triggeredIndex: triggeredRep ? triggeredRep.index : null,
      snippet: triggeredRep ? triggeredRep.snippet : (results[0] ? results[0].snippet : ''),
      message: resultMessage
    };
  } catch (err) {
    return {
      foundElements: false,
      shouldAlarm: false,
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

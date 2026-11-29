(() => {
  "use strict";

  let settings = null;
  let isRunningLoop = false;
  let alarmTimer = null;
  let audioCtx = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Context Invalidation Guard ----------

  function isExtensionValid() {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome?.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function safeStorageSet(data) {
    if (!isExtensionValid()) return Promise.resolve();
    try {
      return chrome.storage.local.set(data).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }

  function safeRuntimeSendMessage(msg) {
    if (!isExtensionValid()) return Promise.resolve();
    try {
      return chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }

  // ---------- Utility Parsers ----------

  function parseRanges(rangeStr) {
    const set = new Set();
    if (!rangeStr) return set;
    for (const part of rangeStr.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const m = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        const start = Math.min(Number(m[1]), Number(m[2]));
        const end = Math.max(Number(m[1]), Number(m[2]));
        for (let i = start; i <= end; i++) set.add(i);
      } else if (/^\d+$/.test(trimmed)) {
        set.add(Number(trimmed));
      }
    }
    return set;
  }

  function parseDepartureMinutes(dateStr) {
    // Example: "04 DEC, 11:15 PM" or "04 DEC, 06:15 AM"
    if (!dateStr) return null;
    const m = dateStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    const ampm = m[3].toUpperCase();
    if (ampm === "PM" && h !== 12) h += 12;
    if (ampm === "AM" && h === 12) h = 0;
    return h * 60 + min;
  }

  function parseTimeInputMinutes(hhmm) {
    if (!hhmm || !hhmm.includes(":")) return null;
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  }

  function isWithinTimeWindow(depMinutes, earliestStr, latestStr) {
    if (depMinutes == null) return true;
    const start = parseTimeInputMinutes(earliestStr);
    const end = parseTimeInputMinutes(latestStr);
    if (start == null || end == null) return true;
    if (start <= end) {
      return depMinutes >= start && depMinutes <= end;
    }
    // Overnight window (e.g., 22:00 to 04:00)
    return depMinutes >= start || depMinutes <= end;
  }

  function extractSeatNumber(titleOrText) {
    if (!titleOrText) return null;
    const m = titleOrText.match(/(\d+)\s*$/);
    return m ? Number(m[1]) : null;
  }

  const MONTH_MAP = {
    JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
    JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12"
  };

  function parsePageDateISO() {
    // Example: "04-Dec-2026" -> "2026-12-04"
    const text = document.querySelector(".ticket-picker .date_time")?.textContent?.trim();
    if (!text) return null;
    const m = text.match(/(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})/);
    if (!m) return null;
    const day = m[1].padStart(2, "0");
    const month = MONTH_MAP[m[2].toUpperCase()];
    if (!month) return null;
    return `${m[3]}-${month}-${day}`;
  }

  async function ensureTargetDate() {
    const { targetDate, endDate, autoSwitchDate } = settings.trainFilter || {};
    if (!targetDate) return true;

    const rangeEnd = endDate && endDate >= targetDate ? endDate : targetDate;
    const currentISO = parsePageDateISO();
    if (!currentISO) return true; // If not on search-result header, proceed

    if (currentISO >= targetDate && currentISO <= rangeEnd) {
      return true;
    }

    if (autoSwitchDate === false) {
      setHUDStatus(`Date ${currentISO} != ${targetDate}`, "running");
      return false;
    }

    const navBtns = [...document.querySelectorAll(".button_set button.next_prev_button")];
    const prevBtn = navBtns.find((b) => /PREV/i.test(b.textContent));
    const nextBtn = navBtns.find((b) => /NEXT/i.test(b.textContent));

    const btnToClick = currentISO < targetDate ? nextBtn : prevBtn;
    if (!btnToClick || btnToClick.disabled) {
      setHUDStatus(`Cannot navigate to ${targetDate}`, "error");
      return false;
    }

    setHUDStatus(`Switching date (${currentISO} → ${targetDate})...`, "running");
    btnToClick.click();

    const start = Date.now();
    while (Date.now() - start < 4000) {
      if (parsePageDateISO() !== currentISO) break;
      await sleep(150);
    }
    await sleep(300);
    return false;
  }

  // ---------- Alarm System ----------

  function playAlarmChime(volume = 0.85) {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      [0, 0.22, 0.44].forEach((offset, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.value = idx % 2 === 0 ? 880 : 1175;
        gain.gain.setValueAtTime(Math.max(0.05, volume * 0.45), now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.19);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      });
    } catch {
      // Ignore audio errors if blocked before user gesture
    }
  }

  function startAlarm(detailText) {
    stopAlarm();
    const alarmCfg = settings?.alarm || { enabled: true, volume: 0.85, repeatSeconds: 20 };

    safeRuntimeSendMessage({
      type: "SEAT_LOCKED_NOTIFY",
      detail: detailText
    });

    if (!alarmCfg.enabled) return;

    playAlarmChime(alarmCfg.volume);
    const startedAt = Date.now();
    const maxMs = (alarmCfg.repeatSeconds || 20) * 1000;

    alarmTimer = setInterval(() => {
      if (Date.now() - startedAt >= maxMs) {
        stopAlarm();
        return;
      }
      playAlarmChime(alarmCfg.volume);
    }, 1100);

    const stopBtn = document.getElementById("bdra-stop-alarm");
    if (stopBtn) stopBtn.style.display = "inline-block";
  }

  function stopAlarm() {
    if (alarmTimer) {
      clearInterval(alarmTimer);
      alarmTimer = null;
    }
    const stopBtn = document.getElementById("bdra-stop-alarm");
    if (stopBtn) stopBtn.style.display = "none";
  }

  // ---------- Floating HUD ----------

  let activeTrainName = "";

  function getActiveTrainName(layoutEl) {
    if (layoutEl) {
      const trip = layoutEl.closest("app-single-trip");
      if (trip) {
        const name = trip.querySelector(".trip-left-info h2")?.textContent?.trim();
        if (name) {
          activeTrainName = name;
          return name;
        }
      }
    }
    const openTrip = document.querySelector("app-single-trip app-seat-layout")?.closest("app-single-trip");
    if (openTrip) {
      const name = openTrip.querySelector(".trip-left-info h2")?.textContent?.trim();
      if (name) {
        activeTrainName = name;
        return name;
      }
    }
    if (document.querySelector("app-seat-layout")) {
      return activeTrainName || "";
    }
    return "";
  }

  function ensureHUD() {
    if (document.getElementById("bdra-hud")) return;
    const hud = document.createElement("div");
    hud.id = "bdra-hud";
    hud.style.cssText = [
      "position:fixed",
      "bottom:18px",
      "right:18px",
      "z-index:9999999",
      "background:rgba(15, 23, 42, 0.94)",
      "backdrop-filter:blur(12px)",
      "-webkit-backdrop-filter:blur(12px)",
      "color:#f8fafc",
      "padding:8px 14px",
      "border-radius:12px",
      "box-shadow:0 12px 32px rgba(0,0,0,0.45), 0 0 0 1px rgba(7, 157, 73, 0.3)",
      "font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      "font-size:12px",
      "display:flex",
      "align-items:center",
      "gap:10px",
      "pointer-events:auto",
      "user-select:none"
    ].join(";");

    hud.innerHTML = `
      <div style="display:flex;align-items:center;gap:7px;">
        <span id="bdra-dot" style="width:9px;height:9px;border-radius:50%;background:#94a3b8;display:inline-block;transition:all 0.3s ease;"></span>
        <span id="bdra-status" style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:#e2e8f0;">BD Rail Assistant: Idle</span>
      </div>

      <span id="bdra-hud-train" style="display:none;align-items:center;gap:5px;padding:3px 9px;border-radius:6px;background:rgba(30,41,59,0.9);border:1px solid rgba(255,255,255,0.12);font-weight:600;font-size:11px;color:#93c5fd;">
        <span>🚆</span>
        <span id="bdra-hud-train-val" style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>
      </span>

      <span id="bdra-hud-seats" style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:6px;background:rgba(7,157,73,0.18);border:1px solid rgba(7,157,73,0.38);font-weight:700;font-size:11px;color:#86efac;">
        <span>💺</span>
        <span id="bdra-hud-seats-val">None</span>
      </span>

      <div style="display:flex;align-items:center;gap:6px;margin-left:2px;">
        <button id="bdra-toggle" style="background:#079d49;color:#ffffff;border:none;border-radius:6px;padding:5px 11px;cursor:pointer;font-weight:700;font-size:11px;transition:background 0.2s ease;">Start</button>
        <button id="bdra-deselect-train" style="display:none;background:#475569;color:#ffffff;border:none;border-radius:6px;padding:5px 11px;cursor:pointer;font-weight:700;font-size:11px;transition:background 0.2s ease;">Deselect Train</button>
        <button id="bdra-deselect" style="display:none;background:#dc2626;color:#ffffff;border:none;border-radius:6px;padding:5px 11px;cursor:pointer;font-weight:700;font-size:11px;transition:background 0.2s ease;">Deselect Seats</button>
        <button id="bdra-stop-alarm" style="display:none;background:#f59e0b;color:#0f172a;border:none;border-radius:6px;padding:5px 11px;cursor:pointer;font-weight:700;font-size:11px;transition:background 0.2s ease;">Mute</button>
      </div>
    `;

    document.body.appendChild(hud);

    document.getElementById("bdra-toggle").addEventListener("click", async () => {
      if (!settings || !isExtensionValid()) return;
      settings.active = !settings.active;
      await safeStorageSet({ settings });
    });

    document.getElementById("bdra-deselect-train").addEventListener("click", () => {
      deselectTrain();
    });

    document.getElementById("bdra-deselect").addEventListener("click", () => {
      deselectAllSeats();
    });

    document.getElementById("bdra-stop-alarm").addEventListener("click", () => {
      stopAlarm();
    });
  }

  function getCurrentlySelectedSeats(layoutEl = document) {
    const btnSeats = [
      ...layoutEl.querySelectorAll(
        "button.btn-seat.seat-selected, button.btn-seat.sleeper-selected, button.btn-seat.selected"
      )
    ];

    if (btnSeats.length > 0) {
      return btnSeats.map((b) => ({
        btn: b,
        label: b.getAttribute("title") || b.textContent.trim(),
        seatNum: extractSeatNumber(b.getAttribute("title") || b.textContent.trim())
      }));
    }

    const rows = [...layoutEl.querySelectorAll("#tbl_price_details tbody tr")];
    const tableSeats = [];
    for (const tr of rows) {
      const tds = tr.querySelectorAll("td");
      if (tds.length >= 2) {
        const label = tds[1].textContent.trim();
        if (label) {
          tableSeats.push({
            btn: null,
            label,
            seatNum: extractSeatNumber(label)
          });
        }
      }
    }
    return tableSeats;
  }

  async function deselectAllSeats() {
    stopAlarm();
    const layoutEl = document.querySelector("app-seat-layout") || document;
    const selectedBtns = [
      ...layoutEl.querySelectorAll(
        "button.btn-seat.seat-selected, button.btn-seat.sleeper-selected, button.btn-seat.selected"
      )
    ];

    for (const btn of selectedBtns) {
      btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      btn.click();
      await sleep(100);
    }

    await waitForAndHandleSwalPopup(250);
    await sleep(150);
    updateSelectionState();
  }

  async function deselectSeat(label) {
    if (!label) return;
    const layoutEl = document.querySelector("app-seat-layout") || document;
    const allBtns = [...layoutEl.querySelectorAll("button.btn-seat")];
    const target = allBtns.find((b) => {
      const titleOrText = (b.getAttribute("title") || b.textContent || "").trim();
      return titleOrText.toUpperCase() === label.toUpperCase();
    });
    if (target) {
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      target.click();
      await waitForAndHandleSwalPopup(250);
      await sleep(100);
      updateSelectionState();
    }
  }

  async function selectSeat(label) {
    if (!label) return;
    const layoutEl = document.querySelector("app-seat-layout") || document;
    const allBtns = [...layoutEl.querySelectorAll("button.btn-seat:not(.seat-booked):not(.seat-hidden)")];
    const target = allBtns.find((b) => {
      const titleOrText = (b.getAttribute("title") || b.textContent || "").trim();
      return titleOrText.toUpperCase() === label.toUpperCase();
    });
    if (target) {
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      target.click();
      await waitForAndHandleSwalPopup(250);
      await sleep(100);
      updateSelectionState();
    }
  }

  async function deselectTrain() {
    stopAlarm();
    await deselectAllSeats();
    activeTrainName = "";
    window.__bdra_lastTrainName = "";

    const openLayouts = [...document.querySelectorAll("app-seat-layout")];
    for (const layoutEl of openLayouts) {
      const closeBtn = layoutEl.querySelector(
        "button.btn-close-seat-layout, button.btn-close, .close, button.modal-close, button[aria-label='Close']"
      );
      if (closeBtn) {
        closeBtn.click();
      }
      layoutEl.remove();
    }
    await sleep(200);

    const emptyBooking = {
      trainName: "",
      coachText: "",
      seatLabels: [],
      availableSeats: [],
      count: 0,
      updatedAt: Date.now()
    };
    await safeStorageSet({ bookingState: emptyBooking });
    setHUDStatus("BD Rail Assistant: Idle", "idle");
    updateSelectionState();
  }

  function updateSelectionState() {
    if (!isExtensionValid()) return;
    const layoutEl = document.querySelector("app-seat-layout");
    const deselectBtn = document.getElementById("bdra-deselect");
    const deselectTrainBtn = document.getElementById("bdra-deselect-train");
    const trainBadge = document.getElementById("bdra-hud-train");
    const trainVal = document.getElementById("bdra-hud-train-val");
    const seatBadge = document.getElementById("bdra-hud-seats");
    const seatVal = document.getElementById("bdra-hud-seats-val");

    const trainName = getActiveTrainName(layoutEl);
    let coachText = "";
    let selected = [];
    let available = [];

    if (layoutEl && trainName) {
      coachText = layoutEl.querySelector(".deck-text")?.textContent?.replace(/\s+/g, " ")?.trim() || "";
      selected = getCurrentlySelectedSeats(layoutEl);
      const availableBtns = [
        ...layoutEl.querySelectorAll(
          "button.btn-seat:not(.seat-booked):not(.seat-hidden):not(.seat-selected):not(.sleeper-selected):not(.selected):not([disabled])"
        )
      ];
      available = availableBtns.map((b) => ({
        label: b.getAttribute("title") || b.textContent.trim(),
        seatNum: extractSeatNumber(b.getAttribute("title") || b.textContent.trim())
      })).filter((s) => s.label);
    }

    const seatLabels = selected.map((s) => s.label);
    const bookingState = {
      trainName: trainName || "",
      coachText: coachText || "",
      seatLabels: seatLabels,
      availableSeats: available,
      count: seatLabels.length,
      updatedAt: Date.now()
    };

    safeStorageSet({ bookingState });

    if (trainBadge && trainVal) {
      if (trainName) {
        trainVal.textContent = trainName;
        trainBadge.style.display = "inline-flex";
      } else {
        trainBadge.style.display = "none";
        trainVal.textContent = "";
      }
    }

    if (seatBadge && seatVal) {
      if (seatLabels.length > 0) {
        seatVal.textContent = seatLabels.join(", ");
        seatBadge.style.display = "inline-flex";
      } else {
        seatVal.textContent = "None";
        seatBadge.style.display = "inline-flex";
      }
    }

    if (deselectBtn) {
      if (seatLabels.length > 0) {
        deselectBtn.style.display = "inline-block";
        deselectBtn.textContent = `Deselect Seats (${seatLabels.length})`;
      } else {
        deselectBtn.style.display = "none";
      }
    }

    if (deselectTrainBtn) {
      if (trainName) {
        deselectTrainBtn.style.display = "inline-block";
      } else {
        deselectTrainBtn.style.display = "none";
      }
    }

    if (seatLabels.length > 0) {
      if (!settings?.active) {
        setHUDStatus(`Locked ${seatLabels.length} seat(s): ${seatLabels.join(", ")}`, "locked");
      }
    } else {
      if (!settings?.active && !alarmTimer) {
        setHUDStatus("BD Rail Assistant: Idle", "idle");
      }
    }
  }

  function setHUDStatus(text, state = "idle") {
    ensureHUD();
    const statusEl = document.getElementById("bdra-status");
    const dotEl = document.getElementById("bdra-dot");
    const toggleEl = document.getElementById("bdra-toggle");
    if (statusEl) statusEl.textContent = text;
    if (dotEl) {
      if (state === "running") {
        dotEl.style.background = "#facc15";
        dotEl.style.boxShadow = "0 0 8px rgba(250, 204, 21, 0.85)";
      } else if (state === "locked") {
        dotEl.style.background = "#22c55e";
        dotEl.style.boxShadow = "0 0 10px rgba(34, 197, 94, 0.95)";
      } else if (state === "error") {
        dotEl.style.background = "#ef4444";
        dotEl.style.boxShadow = "0 0 8px rgba(239, 68, 68, 0.85)";
      } else {
        dotEl.style.background = "#94a3b8";
        dotEl.style.boxShadow = "none";
      }
    }
    if (toggleEl) {
      const active = Boolean(settings?.active);
      toggleEl.textContent = active ? "Stop" : "Start";
      toggleEl.style.background = active ? "#ef4444" : "#079d49";
    }
  }

  // ---------- Seat Scoring Engine ----------

  function applyModeScore(matches, mode, posWeight, negWeight) {
    if (!matches) return 0;
    if (mode === "prioritize") return posWeight;
    if (mode === "avoid") return -negWeight;
    return 0;
  }

  function analyzeCoachSeats(layoutEl) {
    const prefs = settings.seatPrefs;
    const tightLegroomSet = parseRanges(prefs.tightLegroomRanges);
    const nearToiletSet = parseRanges(prefs.nearToiletRanges);
    const avoidSet = parseRanges(prefs.avoidSeatNumbers);

    // Look for seat-rows inside any floor (e.g. #floor-0, #floor-1, #floor-2) or .seat_layout
    const allFloors = [...layoutEl.querySelectorAll("[id^='floor-']")];
    const activeFloor = allFloors.find((f) => f.offsetParent !== null || f.offsetHeight > 0) ||
                        allFloors[allFloors.length - 1] ||
                        layoutEl.querySelector(".seat_layout") ||
                        layoutEl;

    const rows = [...activeFloor.querySelectorAll(".seat-row")];
    const totalRows = Math.max(rows.length, 1);
    const candidates = [];

    rows.forEach((rowEl, rowIdx) => {
      const blocks = [...rowEl.querySelectorAll(".seat-in-row")];
      blocks.forEach((blockEl, blockIdx) => {
        const allBtns = [...blockEl.querySelectorAll("button.btn-seat")];
        const visibleBtns = allBtns.filter((b) => !b.classList.contains("seat-hidden"));

        visibleBtns.forEach((btn, visIdx) => {
          const isAvailable =
            btn.classList.contains("seat-available") &&
            !btn.disabled &&
            !btn.classList.contains("seat-booked");

          if (!isAvailable) return;

          const label = btn.getAttribute("title") || btn.textContent.trim();
          const seatNum = extractSeatNumber(label);
          if (seatNum != null && avoidSet.has(seatNum)) return;

          // Determine window vs middle-of-3 from DOM row geometry
          const isLeftSide = blockIdx === 0;
          const isRightSide = blockIdx === blocks.length - 1;
          const isWindow =
            (isLeftSide && visIdx === 0) ||
            (isRightSide && visIdx === visibleBtns.length - 1);
          const isMiddleOfThree = visibleBtns.length === 3 && visIdx === 1;

          const isTightLegroom = seatNum != null && tightLegroomSet.has(seatNum);
          const isNearToilet = seatNum != null && nearToiletSet.has(seatNum);

          let score = 100;
          score += applyModeScore(isWindow, prefs.windowMode, 30, 30);
          score += applyModeScore(isMiddleOfThree, prefs.middleOfThreeMode, 20, 25);
          score += applyModeScore(isTightLegroom, prefs.tightLegroomMode, 25, 35);
          score += applyModeScore(isNearToilet, prefs.nearToiletMode, 25, 40);

          if (prefs.coachHalf === "front") {
            score += Math.round(((totalRows - rowIdx) / totalRows) * 12);
          } else if (prefs.coachHalf === "back") {
            score += Math.round((rowIdx / totalRows) * 12);
          }

          candidates.push({
            btn,
            label,
            seatNum,
            rowIdx,
            blockIdx,
            visIdx,
            isWindow,
            score
          });
        });
      });
    });

    return candidates;
  }

  function findSideBySideGroup(candidates, seatCount) {
    const byRow = new Map();
    for (const c of candidates) {
      if (!byRow.has(c.rowIdx)) byRow.set(c.rowIdx, []);
      byRow.get(c.rowIdx).push(c);
    }

    let best = null;
    let bestScore = -Infinity;

    for (const rowCandidates of byRow.values()) {
      if (rowCandidates.length < seatCount) continue;

      // Check within same block first (touching side-by-side in same block)
      const byBlock = new Map();
      for (const c of rowCandidates) {
        if (!byBlock.has(c.blockIdx)) byBlock.set(c.blockIdx, []);
        byBlock.get(c.blockIdx).push(c);
      }

      for (const blockSeats of byBlock.values()) {
        if (blockSeats.length >= seatCount) {
          blockSeats.sort((a, b) => a.visIdx - b.visIdx);
          for (let i = 0; i <= blockSeats.length - seatCount; i++) {
            const slice = blockSeats.slice(i, i + seatCount);
            const consecutive = slice.every(
              (s, idx) => idx === 0 || s.visIdx === slice[idx - 1].visIdx + 1
            );
            const bonus = consecutive ? 130 : 95;
            const score = slice.reduce((acc, s) => acc + s.score, 0) + bonus;
            if (score > bestScore) {
              bestScore = score;
              best = slice;
            }
          }
        }
      }

      // Check across entire row (e.g. 4 seats in same row spanning left + right side of aisle)
      if (rowCandidates.length >= seatCount) {
        const sortedRow = [...rowCandidates].sort((a, b) => b.score - a.score);
        const slice = sortedRow.slice(0, seatCount);
        const bonus = seatCount === 4 ? 120 : 85;
        const score = slice.reduce((acc, s) => acc + s.score, 0) + bonus;
        if (score > bestScore) {
          bestScore = score;
          best = slice;
        }
      }
    }

    return best ? { group: best, score: bestScore } : null;
  }

  function findInARowGroup(candidates, seatCount) {
    let best = null;
    let bestScore = -Infinity;

    if (seatCount === 2) {
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const a = candidates[i];
          const b = candidates[j];
          if (Math.abs(a.rowIdx - b.rowIdx) === 1 && a.blockIdx === b.blockIdx) {
            const exactColumn = a.visIdx === b.visIdx;
            const bonus = exactColumn ? 125 : 95;
            const score = a.score + b.score + bonus;
            if (score > bestScore) {
              bestScore = score;
              best = [a, b];
            }
          }
        }
      }
    } else if (seatCount === 3) {
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          for (let k = j + 1; k < candidates.length; k++) {
            const trip = [candidates[i], candidates[j], candidates[k]].sort((x, y) => x.rowIdx - y.rowIdx);
            const [a, b, c] = trip;
            if (a.blockIdx !== b.blockIdx || b.blockIdx !== c.blockIdx) continue;

            const isConsecutiveRows = (b.rowIdx === a.rowIdx + 1 && c.rowIdx === b.rowIdx + 1);
            const isTwoAndOne = (a.rowIdx === b.rowIdx && c.rowIdx === a.rowIdx + 1) ||
                                (b.rowIdx === c.rowIdx && b.rowIdx === a.rowIdx + 1);

            if (isConsecutiveRows && a.visIdx === b.visIdx && b.visIdx === c.visIdx) {
              const score = a.score + b.score + c.score + 125;
              if (score > bestScore) {
                bestScore = score;
                best = trip;
              }
            } else if (isTwoAndOne) {
              const score = a.score + b.score + c.score + 100;
              if (score > bestScore) {
                bestScore = score;
                best = trip;
              }
            }
          }
        }
      }
    } else if (seatCount === 4) {
      // 2x2 box: 2 seats in row R (same block) + 2 seats in row R+1 (same block)
      const byRowBlock = new Map();
      for (const c of candidates) {
        const key = `${c.rowIdx}:${c.blockIdx}`;
        if (!byRowBlock.has(key)) byRowBlock.set(key, []);
        byRowBlock.get(key).push(c);
      }

      for (const [key, listA] of byRowBlock.entries()) {
        if (listA.length < 2) continue;
        const [rStr, bStr] = key.split(":");
        const r = Number(rStr);
        const nextKey = `${r + 1}:${bStr}`;
        const listB = byRowBlock.get(nextKey);
        if (listB && listB.length >= 2) {
          const sliceA = [...listA].sort((x, y) => x.visIdx - y.visIdx).slice(0, 2);
          const sliceB = [...listB].sort((x, y) => x.visIdx - y.visIdx).slice(0, 2);
          const group = [...sliceA, ...sliceB];
          const score = group.reduce((acc, s) => acc + s.score, 0) + 130;
          if (score > bestScore) {
            bestScore = score;
            best = group;
          }
        }
      }

      // Fallback: 4 seats in a column across consecutive rows
      if (!best) {
        for (const c of candidates) {
          const colCandidates = candidates.filter(
            (o) => o.blockIdx === c.blockIdx && o.visIdx === c.visIdx
          );
          colCandidates.sort((x, y) => x.rowIdx - y.rowIdx);
          for (let i = 0; i <= colCandidates.length - 4; i++) {
            const slice = colCandidates.slice(i, i + 4);
            const consecutive = slice.every((s, idx) => idx === 0 || s.rowIdx === slice[idx - 1].rowIdx + 1);
            if (consecutive) {
              const score = slice.reduce((acc, s) => acc + s.score, 0) + 105;
              if (score > bestScore) {
                bestScore = score;
                best = slice;
              }
            }
          }
        }
      }
    }

    return best ? { group: best, score: bestScore } : null;
  }

  function pickBestSeats(candidates, seatCount, adjacencyMode = "side_by_side") {
    if (!candidates || candidates.length === 0) return null;
    const targetCount = Math.min(seatCount, candidates.length);
    if (targetCount === 1 || adjacencyMode === "none" || candidates.length < seatCount) {
      return [...candidates]
        .sort((a, b) => b.score - a.score)
        .slice(0, targetCount);
    }

    const sideRes = findSideBySideGroup(candidates, seatCount);
    const inARowRes = findInARowGroup(candidates, seatCount);

    if (adjacencyMode === "side_by_side") {
      if (sideRes) return sideRes.group;
      if (inARowRes) return inARowRes.group;
    } else if (adjacencyMode === "in_a_row") {
      if (inARowRes) return inARowRes.group;
      if (sideRes) return sideRes.group;
    } else {
      // any_adjacent
      if (sideRes && inARowRes) {
        return sideRes.score >= inARowRes.score ? sideRes.group : inARowRes.group;
      }
      if (sideRes) return sideRes.group;
      if (inARowRes) return inARowRes.group;
    }

    // Fallback: highest-scoring individual seats
    return [...candidates].sort((a, b) => b.score - a.score).slice(0, targetCount);
  }

  // ---------- Coach & Layout Processing ----------

  async function handleSwalPopup() {
    const popup = document.querySelector(
      ".swal2-popup.swal2-show, .swal2-modal.swal2-show, [role='dialog'].swal2-popup"
    );
    if (!popup || window.getComputedStyle(popup).display === "none") {
      return { handled: false, action: null, type: null };
    }

    const htmlContainer = popup.querySelector("#swal2-html-container, .swal2-html-container") || popup;
    const text = htmlContainer.textContent || "";
    const confirmBtn = popup.querySelector("button.swal2-confirm");
    const cancelBtn = popup.querySelector("button.swal2-cancel");

    const extraCoachPref = settings?.popupAction?.extraCoachAction || "okay";
    const releaseSeatPref = settings?.popupAction?.releaseSeatAction || "okay";

    let action = "okay";
    let type = "other";

    if (/service charge|extra coach|additional.*charge/i.test(text)) {
      type = "extra_coach";
      action = extraCoachPref;
    } else if (/seat\(s\).*released|selected.*released/i.test(text)) {
      type = "seat_release";
      action = releaseSeatPref;
    }

    setHUDStatus(`Alert [${type}]: ${action.toUpperCase()}...`, "running");

    if (action === "okay" && confirmBtn) {
      confirmBtn.click();
    } else if (action === "cancel" && cancelBtn) {
      cancelBtn.click();
    } else if (confirmBtn) {
      confirmBtn.click();
    }

    const start = Date.now();
    while (Date.now() - start < 1500) {
      const stillThere = document.querySelector(".swal2-popup.swal2-show, .swal2-modal.swal2-show");
      if (!stillThere || window.getComputedStyle(stillThere).display === "none") break;
      await sleep(40);
    }
    await sleep(80);

    return { handled: true, action, type };
  }

  async function waitForAndHandleSwalPopup(waitMs = 350) {
    const start = Date.now();
    while (Date.now() - start < waitMs) {
      const popup = document.querySelector(
        ".swal2-popup.swal2-show, .swal2-modal.swal2-show, [role='dialog'].swal2-popup"
      );
      if (popup && window.getComputedStyle(popup).display !== "none") {
        return await handleSwalPopup();
      }
      await sleep(30);
    }
    return { handled: false, action: null, type: null };
  }

  async function waitForCoachRender(layoutEl, expectedCoachName, timeoutMs = 2000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const deckText = layoutEl.querySelector(".deck-text")?.textContent || "";
      if (!expectedCoachName || deckText.toUpperCase().includes(expectedCoachName.toUpperCase())) {
        const seats = layoutEl.querySelectorAll(
          ".seat_layout button.btn-seat, [id^='floor-'] button.btn-seat, button.btn-seat"
        );
        if (seats.length > 0) return true;
      }
      await sleep(25);
    }
    return false;
  }

  function isSeatLockedInLayout(layoutEl) {
    const selectedBtns = layoutEl.querySelectorAll(
      "button.btn-seat.seat-selected, button.btn-seat.sleeper-selected, button.btn-seat.selected, button.btn-seat.seat-progress, button.btn-seat.sleeper-progress"
    ).length;
    if (selectedBtns > 0) return true;

    const totalText = layoutEl.querySelector("#tickets_total")?.textContent || "";
    if (/৳\s*[1-9]\d*/.test(totalText)) return true;

    const tableCells = layoutEl.querySelectorAll("#tbl_price_details tbody td").length;
    return tableCells > 0;
  }

  async function clickAndLockSeats(layoutEl, chosenSeats) {
    const chosenLabels = [];
    for (let i = 0; i < chosenSeats.length; i++) {
      if (!settings.active) return false;
      const btn = chosenSeats[i].btn;
      btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      btn.click();
      chosenLabels.push(chosenSeats[i].label);
      if (i < chosenSeats.length - 1) await sleep(150);
    }

    const confirmStart = Date.now();
    let locked = false;
    while (Date.now() - confirmStart < 3500) {
      if (isSeatLockedInLayout(layoutEl)) {
        locked = true;
        break;
      }
      await sleep(50);
    }

    if (locked) {
      settings.active = false;
      await safeStorageSet({ settings });
      updateSelectionState();
      const summary = `Selected: ${chosenLabels.join(", ")}`;
      setHUDStatus(summary, "locked");
      startAlarm(`${summary}. Complete OTP & payment now!`);
      return true;
    }

    return false;
  }

  function findComplementarySeats(selected, candidates, neededCount, adjacencyMode) {
    if (!candidates || candidates.length < neededCount) return null;

    const existing = selected.map((s) => {
      const btn = s.btn;
      if (!btn) return null;
      const rowEl = btn.closest(".seat-row");
      const blockEl = btn.closest(".seat-in-row");
      const parentLayout = btn.closest(".seat_layout") || document;
      const allRows = [...parentLayout.querySelectorAll(".seat-row")];
      const rowIdx = allRows.indexOf(rowEl);
      const allBlocks = rowEl ? [...rowEl.querySelectorAll(".seat-in-row")] : [];
      const blockIdx = allBlocks.indexOf(blockEl);
      const visibleBtns = blockEl ? [...blockEl.querySelectorAll("button.btn-seat:not(.seat-hidden)")] : [];
      const visIdx = visibleBtns.indexOf(btn);
      return { rowIdx, blockIdx, visIdx, label: s.label };
    }).filter(Boolean);

    if (existing.length === 0) {
      return [...candidates].sort((a, b) => b.score - a.score).slice(0, neededCount);
    }

    const scored = candidates.map((c) => {
      let adjBonus = 0;
      for (const ex of existing) {
        if (ex.rowIdx === -1) continue;
        if (adjacencyMode === "side_by_side" || adjacencyMode === "any_adjacent") {
          if (c.rowIdx === ex.rowIdx) {
            adjBonus += (c.blockIdx === ex.blockIdx ? 130 : 85);
          }
        }
        if (adjacencyMode === "in_a_row" || adjacencyMode === "any_adjacent") {
          if (Math.abs(c.rowIdx - ex.rowIdx) === 1 && c.blockIdx === ex.blockIdx) {
            adjBonus += (c.visIdx === ex.visIdx ? 130 : 90);
          }
        }
      }
      return { ...c, totalScore: c.score + adjBonus };
    });

    scored.sort((a, b) => b.totalScore - a.totalScore);
    return scored.slice(0, neededCount);
  }

  async function processSeatLayout(layoutEl) {
    const seatCount = Math.max(1, Math.min(4, settings.seatCount || 1));
    const adjacencyMode =
      settings?.seatPrefs?.adjacencyMode ||
      (settings?.seatPrefs?.preferTogether === false ? "none" : "side_by_side");
    const avoidSet = parseRanges(settings?.seatPrefs?.avoidSeatNumbers);

    // 1. Check existing selections
    const currentlySelected = getCurrentlySelectedSeats(layoutEl);

    // If currently selected seats violate avoidSeatNumbers, deselect them
    for (const s of currentlySelected) {
      if (s.seatNum != null && avoidSet.has(s.seatNum) && s.btn) {
        s.btn.click();
        await sleep(120);
      }
    }

    const validSelected = getCurrentlySelectedSeats(layoutEl);

    // If we already have the exact or more valid seats requested, we are done!
    if (validSelected.length >= seatCount) {
      updateSelectionState();
      return true;
    }

    const neededCount = seatCount - validSelected.length;

    // 2. Direct-hit on current coach: complete or satisfy selection
    const immediateCandidates = analyzeCoachSeats(layoutEl);

    if (validSelected.length > 0 && immediateCandidates.length > 0) {
      const complementary = findComplementarySeats(validSelected, immediateCandidates, neededCount, adjacencyMode);
      if (complementary && complementary.length === neededCount) {
        return await clickAndLockSeats(layoutEl, complementary);
      }
    } else if (validSelected.length === 0) {
      const immediatePick = pickBestSeats(immediateCandidates, seatCount, adjacencyMode);
      if (immediatePick && immediatePick.length === seatCount) {
        return await clickAndLockSeats(layoutEl, immediatePick);
      }
    }

    let fallbackBest = (immediateCandidates.length > 0) ? {
      coachOpt: null,
      seats: pickBestSeats(immediateCandidates, neededCount, adjacencyMode) || []
    } : null;

    // 3. Scan remaining coaches
    const coachSelect = layoutEl.querySelector("select#select-bogie");
    if (!coachSelect) {
      if (fallbackBest && fallbackBest.seats.length > 0) {
        return await clickAndLockSeats(layoutEl, fallbackBest.seats);
      }
      return false;
    }

    const currentVal = coachSelect.value;
    const eligibleCoaches = [...coachSelect.options]
      .map((opt) => {
        const text = opt.textContent.trim();
        const seatMatch = text.match(/(\d+)\s*Seat/i);
        const namePart = text.split("-")[0].trim();
        return {
          value: opt.value,
          name: namePart,
          seatsAvailable: seatMatch ? Number(seatMatch[1]) : 0
        };
      })
      .filter((c) => c.value !== currentVal)
      .sort((a, b) => b.seatsAvailable - a.seatsAvailable);

    for (const coachOpt of eligibleCoaches) {
      if (!settings.active) return false;
      setHUDStatus(`Checking coach ${coachOpt.name}...`, "running");
      coachSelect.value = coachOpt.value;
      coachSelect.dispatchEvent(new Event("change", { bubbles: true }));
      coachSelect.dispatchEvent(new Event("input", { bubbles: true }));

      const swalRes = await waitForAndHandleSwalPopup(350);
      if (swalRes.handled && swalRes.action === "cancel" && swalRes.type === "extra_coach") {
        setHUDStatus(`Skipped extra charge coach ${coachOpt.name}`, "running");
        continue;
      }

      await waitForCoachRender(layoutEl, coachOpt.name, 2000);

      const candidates = analyzeCoachSeats(layoutEl);
      const picked = pickBestSeats(candidates, seatCount, adjacencyMode);
      if (picked && picked.length === seatCount) {
        return await clickAndLockSeats(layoutEl, picked);
      }
      if (picked && picked.length > 0) {
        if (!fallbackBest || picked.length > fallbackBest.seats.length) {
          fallbackBest = { coachOpt, seats: picked };
        }
      }
    }

    // If exact seatCount wasn't found in any coach, lock fallback best available seats
    if (fallbackBest && fallbackBest.seats.length > 0) {
      if (fallbackBest.coachOpt && coachSelect && coachSelect.value !== fallbackBest.coachOpt.value) {
        coachSelect.value = fallbackBest.coachOpt.value;
        coachSelect.dispatchEvent(new Event("change", { bubbles: true }));
        coachSelect.dispatchEvent(new Event("input", { bubbles: true }));
        await waitForAndHandleSwalPopup(350);
        await waitForCoachRender(layoutEl, fallbackBest.coachOpt.name, 2000);
        const refreshed = analyzeCoachSeats(layoutEl);
        const labels = new Set(fallbackBest.seats.map((s) => s.label));
        const matching = refreshed.filter((c) => labels.has(c.label));
        if (matching.length > 0) {
          return await clickAndLockSeats(layoutEl, matching);
        }
      } else {
        return await clickAndLockSeats(layoutEl, fallbackBest.seats);
      }
    }

    return false;
  }

  // ---------- Train & Class Selection ----------

  function isTripEligible(tripEl) {
    if (!tripEl) return false;
    const name = tripEl.querySelector(".trip-left-info h2")?.textContent?.trim() || "";
    const depText = tripEl.querySelector(".journey-start .journey-date")?.textContent?.trim() || "";
    const depMinutes = parseDepartureMinutes(depText);

    const { earliestTime, latestTime, preferredTrains, strictPriorityOnly } = settings?.trainFilter || {};
    if (!isWithinTimeWindow(depMinutes, earliestTime, latestTime)) return false;

    const upperName = name.toUpperCase();
    let priorityIdx = preferredTrains ? preferredTrains.findIndex((p) => upperName.includes(p.toUpperCase())) : -1;
    if (priorityIdx === -1) priorityIdx = 9999;
    if (strictPriorityOnly && preferredTrains && preferredTrains.length > 0 && priorityIdx === 9999) return false;

    return true;
  }

  function getEligibleTrips() {
    const tripEls = [...document.querySelectorAll("app-single-trip")];
    const { preferredTrains } = settings?.trainFilter || {};

    const parsedTrips = tripEls.map((el) => {
      const name = el.querySelector(".trip-left-info h2")?.textContent?.trim() || "";
      const depText = el.querySelector(".journey-start .journey-date")?.textContent?.trim() || "";
      const depMinutes = parseDepartureMinutes(depText);

      const upperName = name.toUpperCase();
      let priorityIdx = preferredTrains ? preferredTrains.findIndex((p) => upperName.includes(p.toUpperCase())) : -1;
      if (priorityIdx === -1) priorityIdx = 9999;

      return { el, name, depMinutes, priorityIdx };
    });

    const filtered = parsedTrips.filter((t) => isTripEligible(t.el));
    filtered.sort((a, b) => a.priorityIdx - b.priorityIdx);
    return filtered;
  }

  function findBestClassCard(tripEl) {
    const seatCount = settings.seatCount || 1;
    const enabledClasses = settings.classPriority.filter((c) => c.enabled);
    const cards = [...tripEl.querySelectorAll(".single-seat-class")];

    // Pass 1: find a class with at least requested seatCount
    for (const pref of enabledClasses) {
      const card = cards.find((c) => {
        const clsName = c.querySelector(".seat-class-name")?.textContent?.trim().toUpperCase();
        const avail = Number(c.querySelector(".all-seats")?.textContent?.trim() || "0");
        const btn = c.querySelector("button.book-now-btn");
        return clsName === pref.name.toUpperCase() && avail >= seatCount && btn;
      });
      if (card) return card;
    }

    // Pass 2: fallback to any class with at least 1 available seat
    for (const pref of enabledClasses) {
      const card = cards.find((c) => {
        const clsName = c.querySelector(".seat-class-name")?.textContent?.trim().toUpperCase();
        const avail = Number(c.querySelector(".all-seats")?.textContent?.trim() || "0");
        const btn = c.querySelector("button.book-now-btn");
        return clsName === pref.name.toUpperCase() && avail > 0 && btn;
      });
      if (card) return card;
    }

    return null;
  }

  async function runAssistantCycle() {
    if (isRunningLoop) return;
    isRunningLoop = true;

    try {
      while (settings?.active && isExtensionValid()) {
        // Handle any pending SweetAlert2 alerts (e.g. attention, extra charge)
        await waitForAndHandleSwalPopup(60);

        // 1. If a seat layout modal is already open, check if its trip is still eligible
        const openLayout = document.querySelector("app-seat-layout");
        if (openLayout) {
          const parentTrip = openLayout.closest("app-single-trip") ||
            [...document.querySelectorAll("app-single-trip")].find((t) => t.contains(openLayout) || t.querySelector("app-seat-layout"));

          const isEligible = parentTrip ? isTripEligible(parentTrip) : false;

          if (!isEligible) {
            setHUDStatus("Closing non-matching train layout...", "running");
            const closeBtn = openLayout.querySelector(
              "button.btn-close-seat-layout, button.btn-close, .close, button.modal-close, button[aria-label='Close']"
            );
            if (closeBtn) {
              closeBtn.click();
            } else {
              openLayout.remove();
            }
            activeTrainName = "";
            window.__bdra_lastTrainName = "";
            await sleep(350);
            updateSelectionState();
            continue;
          }

          const tName = getActiveTrainName(openLayout);
          if (tName) activeTrainName = tName;
          updateSelectionState();
          setHUDStatus(`Analyzing seats in ${activeTrainName}...`, "running");
          const locked = await processSeatLayout(openLayout);
          if (locked) break;

          // If no suitable seats in this layout, close it if active and try next
          const closeBtn = openLayout.querySelector("button.btn-close-seat-layout, button.btn-close, .close");
          if (closeBtn) closeBtn.click();
          activeTrainName = "";
          window.__bdra_lastTrainName = "";
          await sleep(350);
          updateSelectionState();
          continue;
        }

        // 2. Check target journey date before scanning trains
        const dateOk = await ensureTargetDate();
        if (!dateOk) {
          await sleep(600);
          continue;
        }

        // 3. Otherwise scan search results (<app-single-trip>)
        const trips = getEligibleTrips();
        if (trips.length === 0) {
          setHUDStatus("Waiting for matching trains...", "running");
          await sleep(800);
          continue;
        }

        let clickedBookNow = false;
        for (const trip of trips) {
          if (!settings.active || !isExtensionValid()) break;

          // Expand collapsed train card if needed
          const collapsible = trip.el.querySelector(".trip-collapsible");
          const collapseBtn = trip.el.querySelector(".trip-collapse-btn");
          if (collapsible && collapsible.offsetHeight === 0 && collapseBtn) {
            collapseBtn.click();
            await sleep(80);
          }

          const classCard = findBestClassCard(trip.el);
          if (!classCard) continue;

          const clsName = classCard.querySelector(".seat-class-name")?.textContent?.trim();
          activeTrainName = trip.name;
          updateSelectionState();
          setHUDStatus(`Opening ${trip.name} (${clsName})...`, "running");
          classCard.querySelector("button.book-now-btn")?.click();
          clickedBookNow = true;

          // Wait for app-seat-layout to appear inside this trip
          const waitStart = Date.now();
          while (Date.now() - waitStart < 4000) {
            if (trip.el.querySelector("app-seat-layout") || document.querySelector("app-seat-layout")) {
              break;
            }
            await sleep(30);
          }
          break;
        }

        if (!clickedBookNow) {
          setHUDStatus("No matching seats available yet...", "running");
          await sleep(1200);
        }
      }
    } catch (err) {
      if (isExtensionValid()) {
        setHUDStatus(`Error: ${err?.message || "Stopped"}`, "error");
      }
    } finally {
      isRunningLoop = false;
      if (!settings?.active && !alarmTimer && isExtensionValid()) {
        setHUDStatus("BD Rail Assistant: Idle", "idle");
      }
    }
  }

  // ---------- Initialization & Storage Sync ----------

  async function init() {
    if (!isExtensionValid()) return;

    try {
      const stored = await chrome.storage.local.get("settings");
      settings = stored?.settings || null;
    } catch {
      return;
    }

    ensureHUD();
    setHUDStatus(settings?.active ? "Starting..." : "BD Rail Assistant: Idle", settings?.active ? "running" : "idle");

    if (settings?.active) {
      runAssistantCycle();
    } else {
      updateSelectionState();
    }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (!isExtensionValid() || area !== "local" || !changes.settings) return;
        settings = changes.settings.newValue;
        if (settings?.active) {
          setHUDStatus("Assistant Active...", "running");
          runAssistantCycle();
        } else {
          updateSelectionState();
        }
      });
    } catch {}

    try {
      chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!isExtensionValid()) return false;
        if (msg?.type === "SETTINGS_UPDATED" && msg.settings) {
          settings = msg.settings;
          if (settings?.active) {
            setHUDStatus("Assistant Active...", "running");
            runAssistantCycle();
          } else {
            updateSelectionState();
          }
          sendResponse({ ok: true });
          return true;
        }
        if (msg?.type === "DESELECT_ALL_SEATS") {
          deselectAllSeats().then(() => sendResponse({ ok: true })).catch(() => {});
          return true;
        }
        if (msg?.type === "DESELECT_SEAT") {
          deselectSeat(msg.seatLabel).then(() => sendResponse({ ok: true })).catch(() => {});
          return true;
        }
        if (msg?.type === "SELECT_SEAT") {
          selectSeat(msg.seatLabel).then(() => sendResponse({ ok: true })).catch(() => {});
          return true;
        }
        if (msg?.type === "DESELECT_TRAIN") {
          deselectTrain().then(() => sendResponse({ ok: true })).catch(() => {});
          return true;
        }
      });
    } catch {}

    // Detect user manually clicking seats on the page to select or deselect
    document.addEventListener("click", (e) => {
      if (!isExtensionValid()) return;
      if (e.target.closest("button.btn-seat") || e.target.closest("app-seat-layout")) {
        setTimeout(() => { if (isExtensionValid()) updateSelectionState(); }, 200);
        setTimeout(() => { if (isExtensionValid()) updateSelectionState(); }, 600);
      }
    });

    const monitorInterval = setInterval(() => {
      if (!isExtensionValid()) {
        clearInterval(monitorInterval);
        stopAlarm();
        return;
      }
      if (document.querySelector("app-seat-layout")) {
        updateSelectionState();
      }
    }, 700);
  }

  init();
})();

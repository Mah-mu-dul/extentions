const DEFAULT_SETTINGS = {
  active: false,
  seatCount: 1,
  classPriority: [
    { name: "SNIGDHA", enabled: true },
    { name: "S_CHAIR", enabled: true },
    { name: "AC_S", enabled: true },
    { name: "AC_B", enabled: true },
    { name: "F_BERTH", enabled: true },
    { name: "F_SEAT", enabled: true },
    { name: "F_CHAIR", enabled: true },
    { name: "SHOVAN", enabled: false },
    { name: "SHULOV", enabled: false }
  ],
  trainFilter: {
    targetDate: "",
    endDate: "",
    autoSwitchDate: true,
    earliestTime: "00:00",
    latestTime: "23:59",
    strictPriorityOnly: false,
    preferredTrains: []
  },
  seatPrefs: {
    adjacencyMode: "side_by_side",
    windowMode: "prioritize",
    middleOfThreeMode: "avoid",
    tightLegroomMode: "avoid",
    tightLegroomRanges: "24-31",
    nearToiletMode: "avoid",
    nearToiletRanges: "1-7, 52-60",
    preferTogether: true,
    coachHalf: "any",
    avoidSeatNumbers: ""
  },
  popupAction: {
    extraCoachAction: "okay",
    releaseSeatAction: "okay"
  },
  alarm: {
    enabled: true,
    volume: 0.85,
    repeatSeconds: 20
  }
};

let settings = structuredClone(DEFAULT_SETTINGS);

function mergeDefaults(stored) {
  if (!stored) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    classPriority: Array.isArray(stored.classPriority) && stored.classPriority.length
      ? stored.classPriority
      : structuredClone(DEFAULT_SETTINGS.classPriority),
    trainFilter: { ...DEFAULT_SETTINGS.trainFilter, ...(stored.trainFilter || {}) },
    seatPrefs: { ...DEFAULT_SETTINGS.seatPrefs, ...(stored.seatPrefs || {}) },
    popupAction: { ...DEFAULT_SETTINGS.popupAction, ...(stored.popupAction || {}) },
    alarm: { ...DEFAULT_SETTINGS.alarm, ...(stored.alarm || {}) }
  };
}

async function saveSettings() {
  try {
    await chrome.storage.local.set({ settings });
    sendTabMessage({ type: "SETTINGS_UPDATED", settings });
    const msg = document.getElementById("saveMsg");
    if (msg) {
      msg.textContent = "Saved";
      setTimeout(() => {
        msg.textContent = "Settings saved automatically";
      }, 1200);
    }
  } catch {}
}

function updateActiveUI() {
  const btn = document.getElementById("toggleActiveBtn");
  const label = document.getElementById("btnToggleLabel");
  const text = document.getElementById("statusText");
  const pulseEl = document.getElementById("livePulse");
  const tagEl = document.getElementById("liveStateTag");

  if (settings.active) {
    if (label) label.textContent = "Stop";
    btn.classList.add("running");
    text.textContent = "Active — Scanning Railway page";
    if (pulseEl) pulseEl.className = "live-pulse active";
    if (tagEl && tagEl.textContent === "IDLE") {
      tagEl.textContent = "SCANNING";
      tagEl.className = "live-state-tag running";
    }
  } else {
    if (label) label.textContent = "Start";
    btn.classList.remove("running");
    text.textContent = "Ready on eticket.railway.gov.bd";
    if (tagEl && tagEl.textContent === "SCANNING") {
      tagEl.textContent = "IDLE";
      tagEl.className = "live-state-tag";
      if (pulseEl) pulseEl.className = "live-pulse";
    }
  }
}

async function sendTabMessage(msg) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.tabs.sendMessage(tab.id, msg);
    }
  } catch {}
}

function renderLiveBookingState(state) {
  const trainEl = document.getElementById("popupTrainName");
  const seatsEl = document.getElementById("popupSeatNames");
  const tagEl = document.getElementById("liveStateTag");
  const pulseEl = document.getElementById("livePulse");

  const trainName = state?.trainName || "";
  const seatLabels = state?.seatLabels || [];

  if (trainEl) trainEl.textContent = trainName || "None detected";
  if (seatsEl) {
    seatsEl.textContent = seatLabels.length > 0 ? seatLabels.join(", ") : "None";
  }

  if (tagEl && pulseEl) {
    if (seatLabels.length > 0) {
      tagEl.textContent = `LOCKED (${seatLabels.length})`;
      tagEl.className = "live-state-tag locked";
      pulseEl.className = "live-pulse active";
    } else if (settings.active) {
      tagEl.textContent = "SCANNING";
      tagEl.className = "live-state-tag running";
      pulseEl.className = "live-pulse active";
    } else {
      tagEl.textContent = "IDLE";
      tagEl.className = "live-state-tag";
      pulseEl.className = "live-pulse";
    }
  }
}

function makeSortable(listEl, onReorder) {
  let draggedItem = null;

  listEl.addEventListener("dragstart", (e) => {
    const li = e.target.closest("li.sortable-item");
    if (!li) return;
    draggedItem = li;
    li.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
  });

  listEl.addEventListener("dragend", () => {
    if (draggedItem) {
      draggedItem.classList.remove("dragging");
      draggedItem = null;
      onReorder();
    }
  });

  listEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (!draggedItem) return;
    const afterElement = getDragAfterElement(listEl, e.clientY);
    if (afterElement == null) {
      listEl.appendChild(draggedItem);
    } else {
      listEl.insertBefore(draggedItem, afterElement);
    }
  });
}

function getDragAfterElement(container, y) {
  const elements = [...container.querySelectorAll("li.sortable-item:not(.dragging)")];
  return elements.reduce(
    (closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }
      return closest;
    },
    { offset: Number.NEGATIVE_INFINITY, element: null }
  ).element;
}

function renderClassList() {
  const ul = document.getElementById("classList");
  ul.innerHTML = "";
  settings.classPriority.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "sortable-item";
    li.draggable = true;
    li.dataset.name = item.name;

    const left = document.createElement("div");
    left.className = "item-left";

    const handle = document.createElement("span");
    handle.className = "drag-handle";
    handle.textContent = "⋮⋮";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.enabled;
    cb.addEventListener("change", () => {
      settings.classPriority[idx].enabled = cb.checked;
      saveSettings();
    });

    const label = document.createElement("span");
    label.textContent = `${idx + 1}. ${item.name}`;

    left.append(handle, cb, label);
    li.appendChild(left);
    ul.appendChild(li);
  });
}

function renderTrainList() {
  const ul = document.getElementById("trainList");
  ul.innerHTML = "";
  if (settings.trainFilter.preferredTrains.length === 0) {
    const empty = document.createElement("li");
    empty.className = "hint";
    empty.textContent = "No preferred trains added yet (all trains in time window are eligible).";
    ul.appendChild(empty);
    return;
  }

  settings.trainFilter.preferredTrains.forEach((trainName, idx) => {
    const li = document.createElement("li");
    li.className = "sortable-item";
    li.draggable = true;
    li.dataset.name = trainName;

    const left = document.createElement("div");
    left.className = "item-left";

    const handle = document.createElement("span");
    handle.className = "drag-handle";
    handle.textContent = "⋮⋮";

    const label = document.createElement("span");
    label.textContent = `${idx + 1}. ${trainName}`;

    left.append(handle, label);

    const removeBtn = document.createElement("button");
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "✕";
    removeBtn.title = "Remove train";
    removeBtn.addEventListener("click", () => {
      settings.trainFilter.preferredTrains.splice(idx, 1);
      renderTrainList();
      saveSettings();
    });

    li.append(left, removeBtn);
    ul.appendChild(li);
  });
}

function populateForm() {
  updateActiveUI();

  document.getElementById("seatCount").value = String(settings.seatCount);
  document.getElementById("adjacencyMode").value =
    settings.seatPrefs.adjacencyMode ||
    (settings.seatPrefs.preferTogether === false ? "none" : "side_by_side");
  document.getElementById("coachHalf").value = settings.seatPrefs.coachHalf;

  document.getElementById("windowMode").value = settings.seatPrefs.windowMode;
  document.getElementById("middleOfThreeMode").value = settings.seatPrefs.middleOfThreeMode;
  document.getElementById("tightLegroomMode").value = settings.seatPrefs.tightLegroomMode;
  document.getElementById("tightLegroomRanges").value = settings.seatPrefs.tightLegroomRanges;
  document.getElementById("nearToiletMode").value = settings.seatPrefs.nearToiletMode;
  document.getElementById("nearToiletRanges").value = settings.seatPrefs.nearToiletRanges;
  document.getElementById("avoidSeatNumbers").value = settings.seatPrefs.avoidSeatNumbers;

  document.getElementById("extraCoachAction").value = settings.popupAction.extraCoachAction || "okay";
  document.getElementById("releaseSeatAction").value = settings.popupAction.releaseSeatAction || "okay";

  document.getElementById("targetDate").value = settings.trainFilter.targetDate || "";
  document.getElementById("endDate").value = settings.trainFilter.endDate || "";
  document.getElementById("autoSwitchDate").checked = settings.trainFilter.autoSwitchDate !== false;
  document.getElementById("earliestTime").value = settings.trainFilter.earliestTime;
  document.getElementById("latestTime").value = settings.trainFilter.latestTime;
  document.getElementById("strictPriorityOnly").checked = settings.trainFilter.strictPriorityOnly;

  document.getElementById("alarmEnabled").checked = settings.alarm.enabled;
  document.getElementById("alarmVolume").value = settings.alarm.volume;
  document.getElementById("alarmVolumeVal").textContent = `${Math.round(settings.alarm.volume * 100)}%`;
  document.getElementById("alarmRepeat").value = settings.alarm.repeatSeconds;

  renderClassList();
  renderTrainList();
}

function playTestBeep(volume = 0.85) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const now = ctx.currentTime;
  [0, 0.22, 0.44].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = i % 2 === 0 ? 880 : 1175;
    gain.gain.setValueAtTime(volume * 0.4, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.19);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const stored = await chrome.storage.local.get(["settings", "bookingState"]);
  settings = mergeDefaults(stored.settings);
  populateForm();
  renderLiveBookingState(stored.bookingState);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.bookingState) {
        renderLiveBookingState(changes.bookingState.newValue);
      }
      if (changes.settings) {
        settings = mergeDefaults(changes.settings.newValue);
        updateActiveUI();
      }
    }
  });

  // Tabs
  document.querySelectorAll(".tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      tabBtn.classList.add("active");
      document.getElementById(`tab-${tabBtn.dataset.tab}`).classList.add("active");
    });
  });

  // Start / Stop
  document.getElementById("toggleActiveBtn").addEventListener("click", async () => {
    settings.active = !settings.active;
    updateActiveUI();
    await saveSettings();
  });

  const onSettingChanged = async () => {
    settings.active = true;
    updateActiveUI();
    await saveSettings();
  };

  // Seat settings bindings
  document.getElementById("seatCount").addEventListener("change", (e) => {
    settings.seatCount = Number(e.target.value);
    onSettingChanged();
  });
  document.getElementById("adjacencyMode").addEventListener("change", (e) => {
    settings.seatPrefs.adjacencyMode = e.target.value;
    settings.seatPrefs.preferTogether = e.target.value !== "none";
    onSettingChanged();
  });
  document.getElementById("coachHalf").addEventListener("change", (e) => {
    settings.seatPrefs.coachHalf = e.target.value;
    onSettingChanged();
  });
  document.getElementById("windowMode").addEventListener("change", (e) => {
    settings.seatPrefs.windowMode = e.target.value;
    onSettingChanged();
  });
  document.getElementById("middleOfThreeMode").addEventListener("change", (e) => {
    settings.seatPrefs.middleOfThreeMode = e.target.value;
    onSettingChanged();
  });
  document.getElementById("tightLegroomMode").addEventListener("change", (e) => {
    settings.seatPrefs.tightLegroomMode = e.target.value;
    onSettingChanged();
  });
  document.getElementById("tightLegroomRanges").addEventListener("input", (e) => {
    settings.seatPrefs.tightLegroomRanges = e.target.value;
    onSettingChanged();
  });
  document.getElementById("nearToiletMode").addEventListener("change", (e) => {
    settings.seatPrefs.nearToiletMode = e.target.value;
    onSettingChanged();
  });
  document.getElementById("nearToiletRanges").addEventListener("input", (e) => {
    settings.seatPrefs.nearToiletRanges = e.target.value;
    onSettingChanged();
  });
  document.getElementById("avoidSeatNumbers").addEventListener("input", (e) => {
    settings.seatPrefs.avoidSeatNumbers = e.target.value;
    onSettingChanged();
  });
  document.getElementById("extraCoachAction").addEventListener("change", (e) => {
    settings.popupAction.extraCoachAction = e.target.value;
    onSettingChanged();
  });
  document.getElementById("releaseSeatAction").addEventListener("change", (e) => {
    settings.popupAction.releaseSeatAction = e.target.value;
    onSettingChanged();
  });

  const handleDeselectAll = () => {
    sendTabMessage({ type: "DESELECT_ALL_SEATS" });
  };
  const handleDeselectTrain = () => {
    sendTabMessage({ type: "DESELECT_TRAIN" });
  };

  document.getElementById("popupDeselectAllBtn")?.addEventListener("click", handleDeselectAll);
  document.getElementById("popupDeselectTrainBtn")?.addEventListener("click", handleDeselectTrain);

  // Class sortable
  makeSortable(document.getElementById("classList"), () => {
    const newOrder = [...document.querySelectorAll("#classList li.sortable-item")].map((li) => {
      const name = li.dataset.name;
      return settings.classPriority.find((c) => c.name === name);
    }).filter(Boolean);
    settings.classPriority = newOrder;
    renderClassList();
    saveSettings();
  });

  // Train filter & sortable
  document.getElementById("targetDate").addEventListener("change", (e) => {
    settings.trainFilter.targetDate = e.target.value || "";
    saveSettings();
  });
  document.getElementById("endDate").addEventListener("change", (e) => {
    settings.trainFilter.endDate = e.target.value || "";
    saveSettings();
  });
  document.getElementById("autoSwitchDate").addEventListener("change", (e) => {
    settings.trainFilter.autoSwitchDate = e.target.checked;
    saveSettings();
  });

  const updateTimes = () => {
    const eVal = document.getElementById("earliestTime").value || "00:00";
    const lVal = document.getElementById("latestTime").value || "23:59";
    settings.trainFilter.earliestTime = eVal;
    settings.trainFilter.latestTime = lVal;
    saveSettings();
  };
  ["input", "change"].forEach((evt) => {
    document.getElementById("earliestTime").addEventListener(evt, updateTimes);
    document.getElementById("latestTime").addEventListener(evt, updateTimes);
  });
  document.getElementById("strictPriorityOnly").addEventListener("change", (e) => {
    settings.trainFilter.strictPriorityOnly = e.target.checked;
    saveSettings();
  });

  const addTrain = () => {
    const input = document.getElementById("newTrainInput");
    const val = input.value.trim().toUpperCase();
    if (!val) return;
    if (!settings.trainFilter.preferredTrains.includes(val)) {
      settings.trainFilter.preferredTrains.push(val);
      renderTrainList();
      saveSettings();
    }
    input.value = "";
  };
  document.getElementById("addTrainBtn").addEventListener("click", addTrain);
  document.getElementById("newTrainInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") addTrain();
  });

  makeSortable(document.getElementById("trainList"), () => {
    const newOrder = [...document.querySelectorAll("#trainList li.sortable-item")].map(
      (li) => li.dataset.name
    );
    settings.trainFilter.preferredTrains = newOrder;
    renderTrainList();
    saveSettings();
  });

  // Alarm settings
  document.getElementById("alarmEnabled").addEventListener("change", (e) => {
    settings.alarm.enabled = e.target.checked;
    saveSettings();
  });
  document.getElementById("alarmVolume").addEventListener("input", (e) => {
    settings.alarm.volume = Number(e.target.value);
    document.getElementById("alarmVolumeVal").textContent = `${Math.round(settings.alarm.volume * 100)}%`;
    saveSettings();
  });
  document.getElementById("alarmRepeat").addEventListener("change", (e) => {
    settings.alarm.repeatSeconds = Math.max(3, Math.min(120, Number(e.target.value) || 20));
    saveSettings();
  });
  document.getElementById("testAlarmBtn").addEventListener("click", () => {
    playTestBeep(settings.alarm.volume);
  });

  // Reset
  document.getElementById("resetBtn").addEventListener("click", async () => {
    settings = structuredClone(DEFAULT_SETTINGS);
    populateForm();
    await saveSettings();
  });
});

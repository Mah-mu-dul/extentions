// Background service worker for BD Railway Seat Assistant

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
    adjacencyMode: "side_by_side",  // side_by_side | in_a_row | any_adjacent | none
    windowMode: "prioritize",       // prioritize | neutral | avoid
    middleOfThreeMode: "avoid",     // prioritize | neutral | avoid
    tightLegroomMode: "avoid",      // prioritize | neutral | avoid
    tightLegroomRanges: "24-31",
    nearToiletMode: "avoid",        // prioritize | neutral | avoid
    nearToiletRanges: "1-7, 52-60",
    preferTogether: true,
    coachHalf: "any",               // any | front | back
    avoidSeatNumbers: ""
  },
  popupAction: {
    extraCoachAction: "okay",       // okay | cancel
    releaseSeatAction: "okay"       // okay | cancel
  },
  alarm: {
    enabled: true,
    volume: 0.85,
    repeatSeconds: 20
  }
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get("settings");
  if (!existing.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SEAT_LOCKED_NOTIFY") {
    chrome.notifications.create({
      type: "basic",
      iconUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      title: "BD Railway Seat Selected!",
      message: message.detail || "Seats have been selected. Complete OTP and payment now!",
      priority: 2
    });
    sendResponse({ ok: true });
    return true;
  }

  if (message?.type === "GET_DEFAULT_SETTINGS") {
    sendResponse({ defaults: DEFAULT_SETTINGS });
    return true;
  }
});

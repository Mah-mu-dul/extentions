# Web Listener - Slot & Webpage Monitor

A lightweight Chrome Extension (Manifest V3) specifically designed for **booking slots on websites with slot/repetition systems** (e.g. Marathon registrations, Exam appointments, Train tickets, Product restocks).

It periodically checks any website for target text inside a specific class name or ID, inspecting all child elements under that div, and supports filtering by the **N-th repetition** or a **range of repetitions** of that class name.

---

## 🌟 Key Features

### 1. Slot & Repetition Targeting (The Core Feature)
Many slot-based websites (marathons, exams, appointments) display multiple slots or cards with the **same class name** (e.g. 4 marathon category cards with class `_card_`, or 10 exam time-slots with class `slot_box`).
- **All Repetitions:** Checks every matching slot/card on the page.
- **Specific Repetition (N-th Occurrence):** Targets a specific slot by number (e.g. repetition `#2` checks only the 2nd card on the page).
- **Range of Repetitions:** Targets a slice of slots (e.g. repetitions `#2` to `#5` checks the 2nd through 5th slots).

### 2. Deep Child Inspection (All Children Belong to That Div)
- When a repetition div/element is targeted, the extension inspects **all of its children and descendant tags** (`<div>`, `<span>`, `<p>`, `<a>` links, `<td>`, `<button>`, `<li>`, etc.).
- Inspects the full combined text of the div.
- Inspects attributes: `aria-label`, `title`, `alt`, `value`, `href`.

### 3. Partial Class Name & ID Matching
- **Partial Class Names:** Typing `_card_` matches `_card_95kab_108`, `_card_nj2wa_50`, etc.
- **Exact Classes:** Works with or without a leading dot (e.g. `slot` or `.slot`).
- **IDs:** Works with or without `#` (e.g. `slot-2` or `#slot-2`).
- **HTML Tags:** Works with tags (e.g. `tr`, `article`, `div`).

### 4. Trigger Alarm on Absent or Present
- **Beep when ABSENT (Text Disappears):**
  - Perfect for booking: stays **silent** while the slot says `"Sold Out"`, `"Full"`, or `"Coming Soon"`.
  - The second that text disappears (registration opens), it triggers a **loud emergency siren**!
- **Beep when PRESENT (Text Appears):**
  - Stays **silent** while absent.
  - Alarms as soon as `"Available"`, `"Register Now"`, or `"Open"` is found in the slot!

### 5. Instant Alert & Tab Action
- Synthesized loud emergency siren using Web Audio API (unblockable, loops until stopped).
- Audio element fallback (`audio/alarm.wav`).
- Persistent Desktop Notification.
- **Auto-opens the target booking website in Chrome** so you can secure your spot immediately without delay.

---

## 🚀 How to Install in Chrome

1. Open Google Chrome and go to: `chrome://extensions/`
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** (top-left button).
4. Select the folder:  
   `D:\Projects\Extensions\Web Listener`
5. Pin **Web Listener** to your toolbar.

---

## 💡 Real-World Examples

### Example 1: Dhaka International Marathon (Half Marathon Slot)
- **Website URL:** `https://www.dhakainternationalmarathon.org`
- **Check Every:** `1 min 30 sec`
- **Class Name:** `_card_` (matches the 4 marathon cards)
- **Class Repetition:** `Specific (N-th)` ➔ Repetition `#2` (Half Marathon card)
- **Text to Seek:** `Sold Out`
- **Trigger Alarm When:** `Text is ABSENT (Missing)`
- **Behavior:** It checks Card #2 and all its children (`<span>Sold Out</span>` and `aria-label`). While it says "Sold Out", it stays silent. The instant "Sold Out" disappears (registration opens), the alarm blares and opens the website!

### Example 2: Exam Slot Booking (Range of Slots)
- **Website URL:** `https://exam-center.com/schedule`
- **Check Every:** `0 min 45 sec`
- **Class Name:** `slot_row`
- **Class Repetition:** `Range` ➔ From `#2` to `#5`
- **Text to Seek:** `Available`
- **Trigger Alarm When:** `Text is PRESENT (Found)`
- **Behavior:** Monitors slots 2 through 5. The moment any of these slots has "Available", the alarm fires!

---

## 🛑 How to Stop the Alarm
When an alarm triggers, click the extension icon and hit the red **"STOP ALARM SOUND"** button.

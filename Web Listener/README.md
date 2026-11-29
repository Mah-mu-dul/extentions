# Web Listener - Slot & Webpage Monitor

A lightweight Chrome Extension (Manifest V3) specifically designed for **booking slots on websites with slot/repetition systems** (e.g. Exam appointments, Marathon registrations, Train tickets, University test bookings).

---

## 🌟 Key Features

### 1. Flexible Selector (Class, Inline Style, ID, or Tag)
Matches elements using:
- **Inline Style Attributes:** e.g. `background-color: white; color: #424242` or `background-color: white`
- **Class Names (Partial or Exact):** e.g. `tablesorter`, `_card_`, `center`
- **IDs:** e.g. `calendario` or `#calendario`
- **HTML Tags:** e.g. `tr`, `table`, `tbody`, `article`, `div`
*(If a `table` or `tbody` is selected, it automatically targets the rows inside it!)*

### 2. Repetition & Row Targeting
- **All Rows / Repetitions:** Monitors all matching rows/slots on the page.
- **Specific Row / Repetition (N-th):** Targets a specific row number (e.g. Row `#3`).
- **Range of Rows / Repetitions:** Targets a custom slice (e.g. Rows `#2` to `#5`).

### 3. Smart Slot Logic (Alarms If ANY Slot Opens)
- **Beep when ABSENT (Text Disappears):**
  - Stays **silent** as long as **ALL** monitored rows contain the text (e.g. `"NOT LONGER AVAILABLE"` or `"Sold Out"`).
  - The moment **ANY** row is missing the text (i.e. a slot opens up!), it **immediately triggers a loud emergency siren** and identifies the exact row that opened!
- **Beep when PRESENT (Text Appears):**
  - Stays **silent** while absent from all rows.
  - The moment **ANY** row contains the text (e.g. `"AVAILABLE"` or `"Open"`), the alarm sounds!

### 4. Deep Inspection of Every Child Element
- Crawls all children and descendant tags inside each row (`<td>`, `<th>`, `<span>`, `<p>`, `<a>` links, `<button>`, etc.).
- Inspects text content as well as attributes: `title`, `aria-label`, `alt`, `value`, and `href`.

### 5. Instant Alert & Tab Action
- Loud alternating emergency siren via Web Audio API (unblockable in MV3 offscreen document) + audio element fallback.
- Persistent Desktop Notification.
- **Auto-opens the target booking website in Chrome** so you can secure your spot immediately.
- Convenient **"STOP ALARM SOUND"** and **"Test Sound"** buttons.

---

## 🚀 How to Install in Chrome

1. Open Google Chrome and go to: `chrome://extensions/`
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** (top-left button).
4. Select the folder:  
   `D:\Projects\Extensions\Web Listener`
5. Pin **Web Listener** to your Chrome toolbar.

---

## 💡 Practical Setup Examples

### Example 1: University Exam Slot Booking (Table with Inline Style)
```html
<table id="calendario" class="tablesorter">
  <tr style="background-color: white; color: #424242;">
    <td>Sapienza Università di Roma</td>
    <td><span title="seats are fully booked">NOT LONGER AVAILABLE</span></td>
  </tr>
  ...
</table>
```
- **Website URL:** `https://your-exam-site.com/schedule`
- **Class Name, Style, or ID:** `background-color: white; color: #424242` (or `tr`, or `calendario`)
- **Row Selection:** `All Rows / Reps` (or `Range` from `1` to `6`)
- **Text to Seek:** `NOT LONGER AVAILABLE`
- **Trigger Alarm When:** `Text is ABSENT from ANY slot`
- *Outcome:* Stays completely silent while every row is "NOT LONGER AVAILABLE". If a seat opens up in ANY row (e.g. Row 3 changes), the alarm immediately blares:
  `🚨 ALERT: "NOT LONGER AVAILABLE" is MISSING from Row #3! Slot is OPEN!`

### Example 2: Marathon Slot Booking (Cards with Same Class)
- **Website URL:** `https://www.dhakainternationalmarathon.org`
- **Class Name, Style, or ID:** `_card_`
- **Row Selection:** `Specific (N-th)` ➔ Repetition `#2` (Half Marathon card)
- **Text to Seek:** `Sold Out`
- **Trigger Alarm When:** `Text is ABSENT from ANY slot`
- *Outcome:* Stays silent while Card #2 has "Sold Out". The instant it disappears, the alarm alerts you and opens the website!

---

## 🛑 How to Stop the Alarm
When an alarm triggers, click the extension icon and click the bright red **"STOP ALARM SOUND"** button.

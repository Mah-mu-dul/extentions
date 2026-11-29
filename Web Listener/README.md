# Web Listener - Website Monitor & Alert Extension

A lightweight, general-purpose Chrome Extension (Manifest V3) that periodically monitors **any website** for changes in text and triggers a loud audible siren and desktop notification when your condition is met.

---

## 🌟 Key Features

1. **Universal Website Support**
   - Works on any HTTP / HTTPS website.
   - Fetches fresh content with cache-busting to ensure real-time accuracy.

2. **Searches ALL Nested Tags Inside Matched Elements**
   - Inspects **all descendant tags** under the target element or row (`<td>`, `<p>`, `<a>` links, `<span>`, `<div>`, `<button>`, `<li>`, etc.).
   - Also checks HTML tag attributes such as `href`, `value`, `title`, and `aria-label`.
   - For example: if you specify a container `div` or a `tr`, it searches through each `td`, `p`, `link`, etc. inside it!

3. **Flexible Child Element & Range Targeting (`N-th Child`)**
   - **All Children:** Inspects all children and every nested tag inside the element.
   - **Specific Child:** Choose a specific 1-based child number (e.g. child #`2`).
   - **Range of Children:** Set a custom range with **From Child #** and **To Child #** inputs (e.g. from `1` to `5`).

4. **Partial Class Name & Selector Matching**
   - Supports **partial class names** (e.g. typing `card` matches `_card_7xci0_108`, `product-card-container`, etc.).
   - Supports **exact class names** (with or without leading dot: `card` or `.card`).
   - Supports **HTML tag names** (e.g. `tr`, `article`, `section`, `li`, `button`).
   - Supports **standard CSS selectors** (e.g. `#main-content`, `div.items > span`).

5. **Alert Condition Toggle (Beep on Present or Absent)**
   - **Beep when ABSENT:** Stays silent while the seek text is found; triggers a loud alarm when the text is no longer present (ideal for "Coming Soon", "Sold Out", or waiting for a banner to disappear).
   - **Beep when PRESENT:** Stays silent while the seek text is absent; triggers a loud alarm as soon as the text is detected (ideal for "In Stock", "Registration Open", "Tickets Available").

6. **Loud Audio Alarm & Notification**
   - Synthesized emergency siren using the Web Audio API (works offline, loud, unblockable in offscreen document).
   - Desktop push notification that opens the target website upon click.
   - Automatic opening of the target page in a new active tab.
   - Convenient **"STOP ALARM SOUND"** and **"Test Sound"** buttons.

---

## 🚀 How to Install in Chrome

1. Open Google Chrome and navigate to: `chrome://extensions/`
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click the **Load unpacked** button (top-left).
4. Select the folder:  
   `D:\Projects\Extensions\Web Listener`
5. Pin **Web Listener** to your Chrome toolbar for quick access.

---

## ⚙️ Configuration Options

| Setting | Description | Examples |
|---|---|---|
| **Website URL** | Full address of the page you want to monitor | `https://example.com/shop` |
| **Check Every** | Frequency of automatic background checks (min : sec) | `0 min : 30 sec` or `2 min : 0 sec` |
| **Class Name / Selector** | Partial class, full class, tag, or CSS selector | `card`, `tr`, `my-table`, `price-box` |
| **Child Targeting** | Choose `All Children`, `Specific Child` (#), or `Range` (From ➔ To) | `All Children`, `Child #2`, `From 1 ➔ 5` |
| **Text to Seek** | The text snippet to look for (case-insensitive) | `In Stock`, `Coming Soon`, `Register` |
| **Beep When** | Choose whether to alarm on text appearance or disappearance | `Text is ABSENT` or `Text is PRESENT` |

---

## 💡 Practical Examples

### 1. Table Row / Train / Ticket Availability
- **URL:** `https://example-railway.com/search`
- **Class Name:** `tr` (or container `div` / table class)
- **Child Targeting:** `Range` (From `1` to `5`) or `All Children`
- **Text to Seek:** `Available`
- **Beep When:** `Text is PRESENT`
- *Outcome:* Searches each `td`, `p`, `link`, etc. under rows 1 to 5. The moment "Available" appears, the siren sounds!

### 2. Waiting for Registration to Open (Disappearing "Coming Soon")
- **URL:** `https://www.dhakainternationalmarathon.org`
- **Class Name:** `_card_`
- **Child Targeting:** `Specific Child` (#`2`) or `All Children`
- **Text to Seek:** `coming soon`
- **Beep When:** `Text is ABSENT`
- *Outcome:* Stays silent while "coming soon" is present. As soon as it disappears, the alarm alerts you!

---

## 🛑 Silencing the Alarm

When an alarm triggers:
1. Click the Web Listener extension icon in the toolbar.
2. Click the bright red **"STOP ALARM SOUND"** button.

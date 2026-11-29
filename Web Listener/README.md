# Web Listener - Website Monitor & Alert Extension

A lightweight, general-purpose Chrome Extension (Manifest V3) that periodically monitors **any website** for changes in text and triggers a loud audible siren and desktop notification when your condition is met.

---

## 🌟 Key Features

1. **Universal Website Support**
   - Works on any HTTP / HTTPS website.
   - Fetches fresh content with cache-busting to ensure real-time accuracy.

2. **Flexible Child Element Targeting (`N-th Child`)**
   - **Specific child:** Enter a single number like `2` (targets the 2nd child).
   - **Range of children:** Enter ranges like `1-4`, `2-5`, or `1 to 3`.
   - **All children:** Enter `all` or `*` to inspect all direct child elements (or the element itself if it has no children).
   - **Selected list:** Enter comma-separated values like `1, 3, 5`.

3. **Partial Class Name & Selector Matching**
   - Supports **partial class names** (e.g. typing `card` matches `_card_7xci0_108`, `product-card-container`, etc.).
   - Supports **exact class names** (with or without leading dot: `card` or `.card`).
   - Supports **HTML tag names** (e.g. `article`, `section`, `li`, `button`).
   - Supports **standard CSS selectors** (e.g. `#main-content`, `div.items > span`).

4. **Alert Condition Toggle (Beep on Present or Absent)**
   - **Beep when ABSENT:** Stays silent while the seek text is found; triggers a loud alarm when the text is no longer present (ideal for "Coming Soon", "Sold Out", or waiting for a banner to disappear).
   - **Beep when PRESENT:** Stays silent while the seek text is absent; triggers a loud alarm as soon as the text is detected (ideal for "In Stock", "Registration Open", "Tickets Available").

5. **Loud Audio Alarm & Notification**
   - Synthesized emergency siren using the Web Audio API (works offline, loud, unblockable in offscreen document).
   - Desktop push notification that opens the target website upon click.
   - Optional automatic opening of the target page in a new active tab.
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
| **Child Element(s)** | Which child element(s) of the target to check | `all`, `2`, `1-4`, `1, 3` |
| **Class Name / Selector** | Partial class, full class, tag, or selector | `card`, `_card_`, `.price`, `article` |
| **Text to Seek** | The text snippet to look for (case-insensitive) | `In Stock`, `Coming Soon`, `Register` |
| **Beep When** | Choose whether to alarm on text appearance or disappearance | `Text is ABSENT` or `Text is PRESENT` |

---

## 💡 Practical Examples

### 1. Waiting for Registration to Open (Disappearing "Coming Soon")
- **URL:** `https://www.dhakainternationalmarathon.org`
- **Class Name:** `_card_` (or `_card_7xci0_108`)
- **Child Element(s):** `2` (or `all`)
- **Text to Seek:** `coming soon`
- **Beep When:** `Text is ABSENT`
- *Outcome:* Stays silent while "coming soon" is present. The second registration opens and "coming soon" disappears, the alarm blares!

### 2. Product Restock Alert (Appearing "Add to Cart")
- **URL:** `https://example-store.com/item/123`
- **Class Name:** `btn` (or `button`, `buy-box`)
- **Child Element(s):** `all`
- **Text to Seek:** `Add to Cart`
- **Beep When:** `Text is PRESENT`
- *Outcome:* Stays silent while out of stock. As soon as the button says "Add to Cart", the alarm alerts you immediately.

---

## 🛑 Silencing the Alarm

When an alarm triggers:
1. Click the Web Listener extension icon in the toolbar.
2. Click the bright red **"STOP ALARM SOUND"** button.

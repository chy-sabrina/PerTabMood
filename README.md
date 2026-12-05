<div align="center">
  <img src="assets/icon.png" width="130" alt="PerTabMood icon" />
  <h1>PerTabMood</h1>
  <p><strong>Every tab, its own mood.</strong></p>
</div>

Ever wanted to read one website in light mode while keeping the rest of your browser in dark mode?

**PerTabMood lets each browser tab have its own System, Light, or Dark theme preference.** Change one tab without affecting the others. Even two tabs displaying the same website can use different themes.

Unlike color-inversion extensions, PerTabMood uses the Chromium Debugger API to emulate `prefers-color-scheme`, allowing websites to render their own native themes.

![PerTabMood demo](./assets/demo.gif)

## Features

- **Independent per-tab themes** — Set one tab to System, Light, or Dark without affecting other tabs.
- **Native theme rendering** — Emulates the tab's `prefers-color-scheme` preference so websites can render their own light or dark themes.
- **No color inversion** — Does not rely on color filters or forced recoloring.
- **Remembers your choice** — Stores each tab's theme preference for this browser session.

## Quick start

1. Open a supported website.
2. Click the PerTabMood extension icon.
3. Choose System, Light, or Dark for the tab.
4. Switch to another tab and choose its theme independently.

For the best results, set the website's theme to **System**, **Automatic**, or **Follow system settings**.

## Installation

PerTabMood is currently installed manually as an unpacked browser extension.

1. Download or clone this repository.
2. Open your browser's extensions page:
   - **Chrome:** `chrome://extensions`
   - **Brave:** `brave://extensions`
   - **Other Chromium browsers:** Open the browser's extensions page.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the PerTabMood project folder containing `manifest.json`.
6. Open a supported website and click the PerTabMood extension icon.

## How it works

PerTabMood uses the Chromium Debugger API to emulate `prefers-color-scheme` for the selected tab.

1. **Popup** — Displays the current tab's theme preference and lets you choose System, Light, or Dark.
2. **Background service worker** — Handles theme changes and coordinates communication with the browser.
3. **Debugger API** — Applies the selected `prefers-color-scheme` value to the target tab.
4. **Content script** — Reads the current tab's media preference, with a scripting fallback for tabs opened before installation.
5. **Session storage** — Saves Light and Dark overrides per tab for this browser session. System removes the saved override.

For example:

| Browser tab | Theme preference |
|---|---|
| GitHub | System |
| ChatGPT — Tab A | System |
| ChatGPT — Tab B | Light |

PerTabMood changes the theme preference received by the website rather than simply recoloring the page. Light and Dark apply an override; System removes the override so the website can follow the browser's normal preference. The website must support `prefers-color-scheme` for the preference to affect its appearance.

## Important: Website theme settings

PerTabMood works best on websites whose theme is set to **System**, **Automatic**, or **Follow system settings**.

If a website has its own theme setting, that setting may take priority over the browser preference. For example, if ChatGPT is explicitly set to Light mode, switching the tab's preference to Dark mode may not change the website's appearance.

**To let PerTabMood control the appearance, set the website's theme to follow system settings.**

## Permissions

PerTabMood requests the following browser permissions:

- **Debugger API (`debugger`)** — Emulates the selected tab's `prefers-color-scheme` preference.
- **Scripting API (`scripting`)** — Reads the tab's current media preference when needed.
- **Tabs API (`tabs`)** — Identifies the active tab and manages its theme state.
- **Storage API (`storage`)** — Saves theme preferences for this browser session.
- **Host permissions (`<all_urls>`)** — Allows the content script to run on websites across different domains.

While a Light or Dark override is active, Chrome displays a debugger infobar such as **"PerTabMood started debugging this browser."** This is expected: the extension uses the Debugger API to apply the theme override. Choosing System removes the override and closes the debugger connection.

If the browser blocks debugger access or another debugger is already controlling the tab, PerTabMood cannot apply the override.

PerTabMood changes the selected tab's emulated theme preference, not your operating system's global light/dark setting.

## Security and privacy

PerTabMood runs locally in your browser. **The extension's code does not upload your data to the cloud or send data to an external server.**

- Theme preferences are saved for this browser session using the browser's `storage.session` API.
- Theme changes are applied to the selected tab through the Chromium Debugger API.
- No account or cloud service is required.

PerTabMood requests access to website tabs so it can apply the theme preference. Review the permissions above and install the extension only if you are comfortable granting that access.

## Browser compatibility

PerTabMood is designed for Chromium-based browsers that provide the required Debugger API, including:

- Google Chrome 102 or newer
- Brave
- Other compatible Chromium-based browsers

Safari is not supported because it does not provide the required API for this per-tab override.

## Troubleshooting

- **The theme does not change:** Check the extension's status message, make sure the website follows system settings, and try refreshing the page.
- **Debugger connection fails:** Close DevTools or another debugger for the affected tab and try again. Browsers generally allow only one debugger connection per tab.
- **Browser blocks debugger access:** Check browser settings or policies. PerTabMood needs debugger access to apply a theme override.
- **Unsupported page:** Browser-internal pages (such as `chrome://...`, `edge://...`, or `devtools://...`), extension pages, the Chrome Web Store, and restricted `about:blank` or `about:srcdoc` pages cannot be controlled.
- **The override is gone:** Closing a tab removes its saved theme preference. Restarting the browser also clears session preferences.

## Tech stack

- JavaScript
- Chrome Extensions Manifest V3
- Chromium Debugger API
- Chrome Extension APIs (`tabs`, `storage`, `runtime`)
- CSS `prefers-color-scheme` media feature

const status = document.querySelector("#status");
const statusChip = document.querySelector("#status-chip");
const diagnostics = document.querySelector("#diagnostics");
const hostname = document.querySelector("#hostname");
const feedback = document.querySelector("#feedback");
const loading = document.querySelector("#loading");
const preferenceSection = document.querySelector('section[aria-labelledby="preference-label"]');
const unsupportedState = document.querySelector("#unsupported-state");
const unsupportedReason = document.querySelector("#unsupported-reason");
const menuButton = document.querySelector("#menu-button");
const menu = document.querySelector("#menu");
const options = [...document.querySelectorAll(".theme-option")];

let activeTabId;
let currentTheme = "system";
let busy = false;
let unavailable = false;

function themeLabel(theme) {
  return theme === "light" ? "Light" : "Dark";
}

function setFeedback(message, state = "success") {
  status.textContent = message;
  statusChip.textContent = "";
  feedback.className = `feedback ${state}`;
}

function setSelector(theme, unavailableState = false) {
  currentTheme = theme || "system";
  unavailable = unavailableState;
  const selector = document.querySelector("#theme-selector");
  selector.className = `theme-selector theme-${theme || "none"}`;
  options.forEach((option) => {
    const selected = !unavailableState && option.dataset.theme === theme;
    option.setAttribute("aria-checked", String(selected));
    option.tabIndex = selected ? 0 : -1;
    option.classList.toggle("unavailable", unavailableState);
  });
  loading.hidden = true;
}

function setBusy(value) {
  busy = value;
  options.forEach((option) => option.setAttribute("aria-disabled", String(value)));
  document.querySelector("#theme-selector").setAttribute("aria-busy", String(value));
  loading.hidden = !value;
}

function setError(message, code) {
  setFeedback(message, "error");
  const guidance = {
    unsupported: "Try a normal website tab.",
    busy: "Close DevTools or another debugger, then try again.",
    blocked: "Allow debugger access or contact your browser administrator.",
    content_script: "Reload this page once, then try again.",
  };
  diagnostics.textContent = guidance[code] || "You can try again.";
}

function formatHostname(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "chrome:" || parsed.protocol === "chrome-extension:") {
      return parsed.protocol === "chrome:" ? parsed.href.replace(/\/$/, "") : "Browser page";
    }
    return parsed.hostname || parsed.protocol.replace(":", "");
  } catch {
    return "This page";
  }
}

function unsupportedMessage(reason) {
  if (reason === "browser") {
    return "Browser pages cannot be controlled by extensions.";
  }
  if (reason === "extension") {
    return "Extension pages cannot be controlled by this extension.";
  }
  if (reason === "webstore") {
    return "The Chrome Web Store cannot be controlled by extensions.";
  }
  return "This page does not grant extensions access.";
}

function showUnsupported(reason) {
  preferenceSection.hidden = true;
  feedback.hidden = true;
  unsupportedState.hidden = false;
  unsupportedReason.textContent = unsupportedMessage(reason);
}

function describeState(response) {
  if (!response.overridden) {
    setFeedback("Following system settings.");
    statusChip.textContent = response.effectiveTheme ? `Site sees: ${themeLabel(response.effectiveTheme)}` : "";
    return;
  }

  setFeedback(`${themeLabel(response.theme)} preference applied.`);
  diagnostics.textContent = "Chrome's debugger bar stays visible during overrides. Choose System to remove it.";
}

async function sendMessage(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (response?.error) {
    const error = new Error(response.error);
    error.code = response.code;
    throw error;
  }
  return response;
}

async function chooseTheme(theme) {
  if (busy || unavailable || theme === currentTheme) {
    return;
  }

  setBusy(true);
  setFeedback("Applying preference...", "pending");
  diagnostics.textContent = "";

  try {
    const response = await sendMessage({
      type: "set-tab-theme",
      tabId: activeTabId,
      theme: theme === "system" ? null : theme,
    });
    setSelector(response.overridden ? response.theme : "system");
    describeState(response);
  } catch (error) {
    setError(error.message, error.code);
  } finally {
    setBusy(false);
  }
}

function setupKeyboardNavigation() {
  options.forEach((option, index) => {
    option.addEventListener("click", () => chooseTheme(option.dataset.theme));
    option.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          chooseTheme(option.dataset.theme);
        }
        return;
      }
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      options[(index + direction + options.length) % options.length].focus();
    });
  });
}

async function initialize() {
  setupKeyboardNavigation();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || typeof tab.id !== "number") {
    throw new Error("No active tab is available.");
  }

  activeTabId = tab.id;
  const tabUrl = tab.url || tab.pendingUrl || "";
  hostname.textContent = formatHostname(tabUrl);
  hostname.title = tabUrl;
  const response = await sendMessage({ type: "get-tab-theme", tabId: activeTabId });
  if (!response.supported) {
    showUnsupported(response.reason);
    return;
  }

  setSelector(response.overridden ? response.theme : "system");
  describeState(response);
}

initialize().catch((error) => {
  preferenceSection.hidden = false;
  unsupportedState.hidden = true;
  setSelector(null, true);
  setError(error.message, error.code);
  if (!error.code) {
    diagnostics.textContent = "Reload this page and try again.";
  }
});

menuButton.addEventListener("click", () => {
  const open = menu.hidden;
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
});

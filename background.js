const TAB_STATE_PREFIX = "tab-theme:";
const DEBUGGER_VERSION = "1.3";
const tabOperations = new Map();

function stateKey(tabId) {
  return `${TAB_STATE_PREFIX}${tabId}`;
}

async function getSavedTheme(tabId) {
  const stored = await chrome.storage.session.get(stateKey(tabId));
  const theme = stored[stateKey(tabId)];
  return theme === "light" || theme === "dark" ? theme : null;
}

async function saveTheme(tabId, theme) {
  if (theme === null) {
    await chrome.storage.session.remove(stateKey(tabId));
  } else {
    await chrome.storage.session.set({ [stateKey(tabId)]: theme });
  }
}

function makeError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function errorDetails(error) {
  const message = error?.message || String(error);
  if (message.includes("Another debugger") || message.includes("already attached")) {
    return { code: "busy", message: "Another debugger is controlling this tab. Close it and try again." };
  }
  if (message.includes("User denied") || message.includes("permission") || message.includes("policy")) {
    return { code: "blocked", message: "Browser policy blocked debugger access. Allow debugging for this extension or contact your administrator." };
  }
  if (message.includes("Cannot access") || message.includes("Receiving end") || message.includes("Cannot establish")) {
    return { code: "unsupported", message: "This page does not allow extensions. Try a normal website tab." };
  }
  return { code: "unknown", message };
}

function errorMessage(error) {
  return errorDetails(error).message;
}

async function sendThemeCommand(tabId, theme) {
  await chrome.debugger.sendCommand({ tabId }, "Emulation.setEmulatedMedia", {
    media: "",
    features: [{ name: "prefers-color-scheme", value: theme }],
  });
}

async function setEmulatedTheme(tabId, theme) {
  if (theme !== "light" && theme !== "dark") {
    throw makeError("invalid", `Invalid theme: ${theme}`);
  }

  const target = { tabId };
  try {
    await sendThemeCommand(tabId, theme);
  } catch (error) {
    const details = errorDetails(error);
    if (!String(error?.message).toLowerCase().includes("not attached")) {
      throw makeError(details.code, `Browser rejected theme emulation: ${details.message}`);
    }
    try {
      await chrome.debugger.attach(target, DEBUGGER_VERSION);
      await sendThemeCommand(tabId, theme);
    } catch (attachError) {
      const details = errorDetails(attachError);
      throw makeError(details.code, details.message);
    }
  }
  console.info(`[PerTabMood] Tab ${tabId} is now ${theme}`);
}

async function clearEmulatedTheme(tabId) {
  const target = { tabId };
  try {
    await chrome.debugger.sendCommand(target, "Emulation.setEmulatedMedia", {
      media: "",
      features: [],
    });
  } catch (error) {
    if (!String(error?.message).toLowerCase().includes("not attached")) {
      const details = errorDetails(error);
      throw makeError(details.code, `Browser rejected restoring the system preference: ${details.message}`);
    }
  }

  try {
    await chrome.debugger.detach(target);
  } catch (error) {
    if (!String(error?.message).toLowerCase().includes("not attached")) {
      const details = errorDetails(error);
      throw makeError(details.code, `Could not release browser theme control: ${details.message}`);
    }
  }
}

async function askContentScriptForTheme(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "get-current-theme" });
    if (response?.theme === "dark" || response?.theme === "light") {
      return response.theme;
    }
  } catch {
    // The dynamic fallback handles tabs that were open before installation.
  }

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    });
    if (result?.result === "dark" || result?.result === "light") {
      return result.result;
    }
    throw new Error("No theme was returned.");
  } catch (error) {
    const details = errorDetails(error);
    throw makeError("content_script", `Cannot read this tab's theme: ${details.message}`);
  }
}

async function getTabDetails(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const url = tab.url || tab.pendingUrl || "";
  let reason = null;
  if (/^(chrome|edge|devtools):/i.test(url)) {
    reason = "browser";
  } else if (/^(chrome-extension|view-source):/i.test(url)) {
    reason = "extension";
  } else if (/^(https?:\/\/)?chrome\.google\.com\/webstore(?:[/?#]|$)/i.test(url)) {
    reason = "webstore";
  } else if (/^about:(blank|srcdoc)$/i.test(url)) {
    reason = "restricted";
  }
  return { tab, supported: reason === null, reason };
}

function runTabOperation(tabId, operation) {
  const previous = tabOperations.get(tabId) || Promise.resolve();
  const current = previous.catch(() => {}).then(operation);
  tabOperations.set(tabId, current);
  return current.finally(() => {
    if (tabOperations.get(tabId) === current) {
      tabOperations.delete(tabId);
    }
  });
}

function unsupportedPageMessage(reason) {
  if (reason === "browser") {
    return "Browser pages cannot be controlled by extensions.";
  }
  if (reason === "extension") {
    return "Extension pages cannot be controlled by this extension.";
  }
  if (reason === "webstore") {
    return "The Chrome Web Store cannot be controlled by extensions.";
  }
  return "This page does not allow theme emulation.";
}

async function handleMessage(message) {
  const tabId = message.tabId;
  if (!Number.isInteger(tabId)) {
    throw makeError("invalid", "No valid active tab was found.");
  }

  if (message.type === "get-tab-theme") {
    const { supported, reason } = await getTabDetails(tabId);
    if (!supported) {
      return { theme: null, supported: false, reason, overridden: false };
    }
    const savedTheme = await getSavedTheme(tabId);
    const effectiveTheme = savedTheme || await askContentScriptForTheme(tabId);
    return {
      theme: savedTheme,
      effectiveTheme,
      supported: true,
      overridden: Boolean(savedTheme),
    };
  }

  if (message.type === "set-tab-theme") {
    const theme = message.theme;
    if (theme !== null && theme !== "light" && theme !== "dark") {
      throw makeError("invalid", `Invalid theme: ${theme}`);
    }

    return runTabOperation(tabId, async () => {
      const { supported, reason } = await getTabDetails(tabId);
      if (!supported) {
        throw makeError("unsupported", unsupportedPageMessage(reason));
      }

      if (theme === null) {
        await clearEmulatedTheme(tabId);
      } else {
        await setEmulatedTheme(tabId, theme);
      }
      await saveTheme(tabId, theme);
      return {
        theme,
        effectiveTheme: theme || await askContentScriptForTheme(tabId).catch(() => null),
        supported: true,
        overridden: Boolean(theme),
      };
    });
  }

  throw makeError("invalid", `Unknown message: ${message.type}`);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "content-script-ready") {
    const tabId = sender.tab?.id;
    if (Number.isInteger(tabId)) {
      runTabOperation(tabId, async () => {
        const theme = await getSavedTheme(tabId);
        if (theme) {
          await setEmulatedTheme(tabId, theme);
        }
      }).catch((error) => console.warn(`[PerTabMood] ${errorMessage(error)}`));
    }
    return false;
  }

  if (message?.type === "get-tab-theme" || message?.type === "set-tab-theme") {
    handleMessage(message)
      .then(sendResponse)
      .catch((error) => sendResponse({ error: errorMessage(error), code: error?.code || errorDetails(error).code }));
    return true;
  }
  return false;
});

chrome.debugger.onDetach.addListener((source, reason) => {
  if (!Number.isInteger(source.tabId)) {
    return;
  }
  if (reason === "canceled_by_user") {
    runTabOperation(source.tabId, async () => {
      await saveTheme(source.tabId, null);
    }).catch((error) => console.warn(`[PerTabMood] ${errorMessage(error)}`));
  }
  console.warn(`[PerTabMood] Debugger detached from tab ${source.tabId}`);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabOperations.delete(tabId);
  chrome.storage.session.remove(stateKey(tabId));
});

chrome.action.onClicked.addListener((tab) => {
  if (!tab?.id) {
    return;
  }

  chrome.tabs.sendMessage(tab.id, { type: "toggle-mini-timer" }, () => void chrome.runtime.lastError);
});

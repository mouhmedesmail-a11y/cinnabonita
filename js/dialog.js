let activeStoreDialog = null;

function setStorePageInert(inert) {
  document.querySelectorAll("body > header, body > main, body > footer, body > .wa-float").forEach((element) => {
    element.inert = inert;
  });
}

export function activateStoreDialog(panel, opener, close) {
  activeStoreDialog = { panel, opener, close };
  setStorePageInert(true);
  panel.querySelector("button").focus({ preventScroll: true });
}

export function deactivateStoreDialog(panel) {
  if (activeStoreDialog?.panel !== panel) return null;
  const { opener } = activeStoreDialog;
  activeStoreDialog = null;
  setStorePageInert(false);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  return opener;
}

document.addEventListener("keydown", (event) => {
  if (!activeStoreDialog || event.defaultPrevented) return;
  const { panel, close } = activeStoreDialog;

  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== "Tab") return;

  const controls = [...panel.querySelectorAll("button, input, select, textarea, a[href]")].filter(
    (element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length
  );
  const first = controls[0];
  const last = controls.at(-1);
  if (!first) return;

  if (
    !panel.contains(document.activeElement) ||
    (event.shiftKey ? document.activeElement === first : document.activeElement === last)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
});

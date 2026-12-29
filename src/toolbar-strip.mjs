export function mountToolbarStripWhenAvailable(container, ui, createStrip, MutationObserverCtor) {
  const mount = () => {
    const host = container.querySelector(".pdf-toolbar-right") || container.querySelector(".pdf-toolbar");
    if (!host) return false;

    if (!ui.tbStrip) ui.tbStrip = createStrip();
    if (ui.tbStrip.parentNode !== host) host.appendChild(ui.tbStrip);
    return true;
  };

  if (mount()) {
    ui.toolbarObserver?.disconnect();
    ui.toolbarObserver = null;
    return true;
  }

  if (!ui.toolbarObserver && MutationObserverCtor) {
    const observer = new MutationObserverCtor(() => {
      if (!mount()) return;
      observer.disconnect();
      if (ui.toolbarObserver === observer) ui.toolbarObserver = null;
    });
    ui.toolbarObserver = observer;
    observer.observe(container, { childList: true, subtree: false });
  }
  return false;
}

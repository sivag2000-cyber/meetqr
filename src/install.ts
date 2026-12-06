// Chromium supplies this one-use event when it can offer a native installation.
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function setupAppInstall() {
  const action = document.querySelector<HTMLElement>('#install-action')!;
  const button = document.querySelector<HTMLButtonElement>('#btn-install')!;
  const help = document.querySelector<HTMLDialogElement>('#install-help')!;
  const standalone = window.matchMedia('(display-mode: standalone)');
  let installed = false;
  let prompting = false;
  let pending: InstallPrompt | null = null;

  function updateVisibility() {
    const ios = navigator as Navigator & { standalone?: boolean };
    action.hidden = installed || standalone.matches || ios.standalone === true;
    if (action.hidden && help.open) help.close();
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event as InstallPrompt;
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    pending = null;
    updateVisibility();
  });
  standalone.addEventListener('change', updateVisibility);
  updateVisibility();

  button.addEventListener('click', async () => {
    if (prompting) return;
    if (!pending) {
      help.showModal();
      return;
    }
    const event = pending;
    pending = null;
    prompting = true;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      if (!action.hidden) help.showModal();
    } finally {
      prompting = false;
    }
  });
  document.querySelector('#install-done')!.addEventListener('click', () => help.close());
}

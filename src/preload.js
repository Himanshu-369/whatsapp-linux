const { ipcRenderer, webFrame, contextBridge } = require('electron');

// Track unread messages from document title
let lastUnreadCount = 0;

function checkUnreadCount() {
  const title = document.title;
  const match = title.match(/^\((\d+)\)/);
  const count = match ? parseInt(match[1], 10) : 0;

  if (count !== lastUnreadCount) {
    lastUnreadCount = count;
    ipcRenderer.send('update-unread-count', count);
  }
}

// VoIP Call Enablement Script injected into the Page's Main World
const voipHookScript = `
(function() {
  if (window.__whatsappVoipHookInjected) return;
  window.__whatsappVoipHookInjected = true;

  console.log('[WhatsApp Linux] Initializing Voice & Video WebRTC Call unlocker & Windows environment staging...');

  // 1. Stage Windows 10/11 environment in Navigator & Client Hints
  try {
    Object.defineProperty(navigator, 'platform', {
      get: () => 'Win32',
      configurable: false,
      enumerable: true
    });
  } catch (e) {}

  if (navigator.userAgentData) {
    try {
      Object.defineProperty(navigator.userAgentData, 'platform', {
        get: () => 'Windows',
        configurable: false,
        enumerable: true
      });
      if (navigator.userAgentData.getHighEntropyValues) {
        const origGetHighEntropy = navigator.userAgentData.getHighEntropyValues.bind(navigator.userAgentData);
        navigator.userAgentData.getHighEntropyValues = async function(hints) {
          const res = await origGetHighEntropy(hints);
          if (hints.includes('platform')) res.platform = 'Windows';
          if (hints.includes('platformVersion')) res.platformVersion = '15.0.0';
          return res;
        };
      }
    } catch (e) {}
  }

  // 2. VoIP Stack Initialization & Module Hooking
  let voipStackInited = false;
  let voipInitPromise = null;
  let nextVoipAttempt = 0;
  let voipBackoff = 2000;
  let inAdjustableWidth = false;

  function wrapAdjMod(res) {
    if (res && res.useAdjustableChatListWidth && !res.__wrappedForLinuxResize) {
      res.__wrappedForLinuxResize = true;
      const origFn = res.useAdjustableChatListWidth;
      res.useAdjustableChatListWidth = function(isExpanded, activeChat) {
        inAdjustableWidth = true;
        try {
          return origFn.apply(this, arguments);
        } finally {
          inAdjustableWidth = false;
        }
      };
    }
    return res;
  }

  function setupRequireHook() {
    if (!window.require || window.require.__wrappedForLinuxAdj) return;
    const origRequire = window.require;
    const newRequire = function(modName) {
      const res = origRequire.apply(this, arguments);
      if (modName === 'useWAWebAdjustableChatListWidth') {
        wrapAdjMod(res);
      }
      return res;
    };
    newRequire.__wrappedForLinuxAdj = true;
    Object.assign(newRequire, origRequire);
    window.require = newRequire;
  }

  // Shares one in-flight init and backs off after a failed stack.voipInit (2s -> 60s),
  // otherwise every caller hammers the VoIP stack while it is not ready yet.
  // force = true (user starts a call) skips the backoff wait.
  function performVoipInit(force) {
    if (voipStackInited) return Promise.resolve(true);
    if (voipInitPromise) return voipInitPromise;
    if (!force && Date.now() < nextVoipAttempt) return Promise.resolve(false);
    // Background attempts wait until the chat list is up: loading the calling module during boot
    // competes with WhatsApp's own startup. A real call (force) never waits.
    if (!force && !document.querySelector('#pane-side')) return Promise.resolve(false);
    voipInitPromise = doVoipInit().finally(() => { voipInitPromise = null; });
    return voipInitPromise;
  }

  async function doVoipInit() {
    try {
      if (!window.require) return false;
      const meUser = window.require('WAWebUserPrefsMeUser');
      if (!meUser) return false;
      const lid = meUser.getMaybeMeDeviceLid();
      if (!lid) return false; // Wait until authenticated & account synced

      const pn = meUser.getMaybeMeDevicePn();
      const userPn = pn && !pn.isLid() ? window.require('WAWebWidFactory').asUserWidOrThrow(pn) : null;

      const stackMod = window.require('WAWebVoipStackInterface');
      if (!stackMod || !stackMod.getVoipStackInterface) return false;
      const stack = await stackMod.getVoipStackInterface();
      if (!stack || !stack.voipInit) return false;

      console.log('[WhatsApp Linux] Executing stack.voipInit for', lid.toString());
      await stack.voipInit(
        pn ? pn.toString({ legacy: true }) : '',
        userPn ? userPn.toString({ legacy: true }) : '',
        lid ? lid.toString({ legacy: true }) : ''
      );
      try {
        await stack.setHideMyIp(false);
      } catch (e) {}

      voipStackInited = true;
      window.__voipStackActuallyInited = true;

      try {
        const emitterMod = window.require('WAWebVoipInitEventEmitter');
        if (emitterMod && emitterMod.VoipInitEventEmitter) {
          emitterMod.VoipInitEventEmitter.triggerVoipInitSuccess();
        }
      } catch (e) {}

      console.log('[WhatsApp Linux] VoIP engine initialized successfully. Calling fully enabled!');
      return true;
    } catch (err) {
      nextVoipAttempt = Date.now() + voipBackoff;
      voipBackoff = Math.min(voipBackoff * 2, 60000);
      console.warn('[WhatsApp Linux] performVoipInit error (retry in ' + voipBackoff / 2000 + 's):', err);
      return false;
    }
  }

  function patchVoipModules() {
    try {
      if (!window.require) return false;
      let debug = null;
      try {
        debug = window.require('__debug');
      } catch (e) {}

      if (!debug || !debug.modulesMap) return false;

      const hasEnv = !!debug.modulesMap['WAWebEnvironment'];
      const hasGating = !!debug.modulesMap['WAWebVoipGatingUtils'];
      const hasABProps = !!debug.modulesMap['WAWebABProps'];

      if (!hasEnv || !hasGating) return false;

      const env = window.require('WAWebEnvironment');
      const gating = window.require('WAWebVoipGatingUtils');
      const abProps = hasABProps ? window.require('WAWebABProps') : null;

      // Ensure window.require intercepts useWAWebAdjustableChatListWidth
      setupRequireHook();

      // isWindows MUST be false so WhatsApp uses the native WebRTC browser stack for all calls and signaling.
      // It returns true ONLY when inAdjustableWidth is true (during useAdjustableChatListWidth execution)
      if (env) {
        Object.defineProperty(env, 'isWindows', {
          get: () => inAdjustableWidth,
          configurable: true,
          enumerable: true
        });
      }

      // VoIP Gating Overrides
      if (gating) {
        gating.isCallingEnabled = () => true;
        gating.isVoipDownloadEnabled = () => true;
        gating.isUnsupportedBrowserForWebCalling = () => false;
        gating.getUnsupportedBrowserReason = () => null;
        gating.isWebCallingUiEnabled = () => true;
      }

      // Feature flags (AB props)
      if (abProps && abProps.getABPropConfigValue && !abProps.getABPropConfigValue.__linuxPatched) {
        const origGetABProp = abProps.getABPropConfigValue;
        abProps.getABPropConfigValue = function(key) {
          switch (key) {
            case 'web_voip_runtime_stack_selection_enabled':
              return false;
            case 'enable_web_calling':
            case 'enable_web_group_calling':
            case 'web_voip_call_tab_new_call':
            case 'enable_wds_calling_dropdown':
            case 'enable_web_calling_nux':
            case 'enable_web_calling_beta_upsell':
            case 'coex_calling_permissions_3p_enabled':
            case 'voip_call_survey':
              return true;
            case 'calling_lid_version':
              return 1;
            case 'heartbeat_interval_s':
              return 5;
            default:
              return origGetABProp.apply(this, arguments);
          }
        };
        abProps.getABPropConfigValue.__linuxPatched = true;
      }

      // Patch EnsureVoipInited to perform the actual VoIP initialization
      try {
        const ensureMod = window.require('WAWebEnsureVoipInited');
        if (ensureMod) {
          ensureMod.ensureVoipInitialized = async function() {
            const ok = await performVoipInit(true);
            return !ok;
          };
        }
      } catch (err) {}

      // Wrap startWAWebVoipCall so calls always ensure voipInit before dialing
      try {
        const startMod = window.require('WAWebVoipStartCall');
        if (startMod && !startMod.__wrappedForLinuxVoip) {
          startMod.__wrappedForLinuxVoip = true;
          const origStartCall = startMod.startWAWebVoipCall;
          startMod.startWAWebVoipCall = async function() {
            console.log('[WhatsApp Linux] Call initiated, ensuring VoIP stack is ready...');
            await performVoipInit(true);
            return origStartCall.apply(this, arguments);
          };
        }
      } catch (err) {}

      // Patch Outgoing Call Consent so calls dial immediately on click
      try {
        const consentMod = window.require('WAWebVoipOutgoingCallConsent');
        if (consentMod) {
          consentMod.hasOutgoingCallConsent = () => Promise.resolve(true);
        }
      } catch (err) {}

      // Suppress "Download WhatsApp for Windows" desktop upselling banners, toasts, and buttons
      try {
        const hooks = window.require('WAWebDesktopUpsellPlatformAwareHooks');
        if (hooks) {
          hooks.useWAWebDesktopUpsellPlatformCheck = () => false;
          hooks.useWAWebDesktopUpsellPlatformAwareOsVersionCheck = () => false;
        }
      } catch (err) {}

      try {
        const utils = window.require('WAWebDesktopUpsellUtils');
        if (utils) {
          utils.getUserDesktopOs = () => null;
          utils.isWebUserOnSupportedWindowsOSForUWPAsync = () => Promise.resolve(false);
          utils.isWebUserOnSupportedMacOSForCatalystAsync = () => Promise.resolve(false);
          utils.isEmptyStateUpsellBannerVariantEnabled = () => false;
          utils.getEmptyStateUpsellBannerVariant = () => 0;
        }
      } catch (err) {}

      try {
        const qrBannerMod = window.require('useWAWebDesktopUpsellQRCodeBannerType');
        if (qrBannerMod) {
          qrBannerMod.useWAWebDesktopUpsellQRCodeBannerType = () => 0;
        }
      } catch (err) {}

      try {
        const commonStrings = window.require('WAWebDesktopUpsellCommonStrings');
        if (commonStrings) {
          commonStrings.getDesktopUpsellDownloadWhatsAppTitle = () => 'WhatsApp';
          commonStrings.getDesktopUpsellIntroPanelText = () => 'Send and receive messages without keeping your phone online.';
          commonStrings.getDesktopAppDownloadFromStoreBtnLabel = () => null;
          commonStrings.getDesktopAppDownloadBtnLabel = () => null;
          commonStrings.getDesktopUpsellToastbarLabel = () => null;
        }
      } catch (err) {}

      // Ensure Chat List separation bar / width resizing is active
      try {
        wrapAdjMod(window.require('useWAWebAdjustableChatListWidth'));
      } catch (err) {}

      // Background attempt to initialize VoIP as soon as user is logged in
      performVoipInit();

      return true;
    } catch (err) {
      console.error('[WhatsApp Linux] Error patching VoIP modules:', err);
      return false;
    }
  }

  // Attempt patching immediately and poll until modules are ready
  if (!patchVoipModules()) {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      if (patchVoipModules() || attempts > 120) {
        clearInterval(interval);
      }
    }, 500);
  }

  // Keep re-asserting patches, suppressing upsells, and initialize VoIP once logged in
  setInterval(() => {
    try {
      if (!window.require) return;
      setupRequireHook();
      try {
        wrapAdjMod(window.require('useWAWebAdjustableChatListWidth'));
      } catch (e) {}
      const gating = window.require('WAWebVoipGatingUtils');
      if (gating && (!gating.isCallingEnabled() || !gating.isWebCallingUiEnabled())) {
        patchVoipModules();
      }
      try {
        const hooks = window.require('WAWebDesktopUpsellPlatformAwareHooks');
        if (hooks && hooks.useWAWebDesktopUpsellPlatformCheck() !== false) {
          hooks.useWAWebDesktopUpsellPlatformCheck = () => false;
          hooks.useWAWebDesktopUpsellPlatformAwareOsVersionCheck = () => false;
        }
        try {
          const utils = window.require('WAWebDesktopUpsellUtils');
          if (utils) {
            utils.getUserDesktopOs = () => null;
            utils.isWebUserOnSupportedWindowsOSForUWPAsync = () => Promise.resolve(false);
            utils.isWebUserOnSupportedMacOSForCatalystAsync = () => Promise.resolve(false);
            utils.isEmptyStateUpsellBannerVariantEnabled = () => false;
            utils.getEmptyStateUpsellBannerVariant = () => 0;
          }
        } catch (e) {}
        try {
          const qrBannerMod = window.require('useWAWebDesktopUpsellQRCodeBannerType');
          if (qrBannerMod) {
            qrBannerMod.useWAWebDesktopUpsellQRCodeBannerType = () => 0;
          }
        } catch (e) {}
        const commonStrings = window.require('WAWebDesktopUpsellCommonStrings');
        if (commonStrings && commonStrings.getDesktopAppDownloadFromStoreBtnLabel() !== null) {
          commonStrings.getDesktopUpsellDownloadWhatsAppTitle = () => 'WhatsApp';
          commonStrings.getDesktopUpsellIntroPanelText = () => 'Send and receive messages without keeping your phone online.';
          commonStrings.getDesktopAppDownloadFromStoreBtnLabel = () => null;
          commonStrings.getDesktopAppDownloadBtnLabel = () => null;
          commonStrings.getDesktopUpsellToastbarLabel = () => null;
        }
      } catch (e) {}
      if (!voipStackInited) {
        performVoipInit();
      }
    } catch (e) {}
  }, 10000);

  // Native notification behaviour: click brings the window back from the tray,
  // tray "Mute notifications" swallows them.
  const NativeNotification = window.Notification;
  if (NativeNotification && window.waLinux) {
    window.Notification = class extends NativeNotification {
      constructor(title, options) {
        if (window.waLinux.isMuted()) {
          return Object.assign(new EventTarget(), { title, close() {} });
        }
        super(title, options);
        this.addEventListener('click', () => window.waLinux.showWindow());
      }
    };
  }
})();
`;

// Personal theme: theme.css (from main) with its .wl-dark/.wl-light placeholders swapped for
// the selectors WhatsApp uses to declare WDS tokens. Those are hashed classes that change
// between WA releases, so they are discovered from the live stylesheets.
let themeCss = null;
let themeStyle = null;
let themeSig = '';
function applyTheme() {
  if (!themeCss || !document.head) return;
  const dark = ['body.dark'];
  const light = [':root'];
  for (const sheet of document.styleSheets) {
    if (sheet.ownerNode === themeStyle) continue; // our own output, else every rewrite feeds the next
    let rules;
    try { rules = sheet.cssRules; } catch (e) { continue; }
    for (const r of rules) {
      const v = r.style && r.selectorText && r.style.getPropertyValue('--WDS-surface-default').trim();
      if (!v || !v.startsWith('#')) continue;
      (/^#[01]/.test(v) ? dark : light).push(r.selectorText);
    }
  }
  const sig = dark.join() + '|' + light.join();
  if (sig === themeSig) return;
  themeSig = sig;
  if (!themeStyle) themeStyle = document.createElement('style');
  themeStyle.textContent = themeCss.replace('.wl-dark {', dark.join(',') + ' {').replace('.wl-light {', light.join(',') + ' {');
  document.head.appendChild(themeStyle); // re-append keeps it last in the cascade
  if (document.body) sendThemeColors();
}

// The title bar is a separate page (titlebar.html); send it our header colours so it matches light/dark
function sendThemeColors() {
  const cs = getComputedStyle(document.body);
  const v = (name) => cs.getPropertyValue(name).trim();
  ipcRenderer.send('theme-colors', {
    bg: v('--WDS-surface-emphasized'),
    fg: v('--WDS-content-default'),
    muted: v('--WDS-content-deemphasized'),
    line: v('--WDS-lines-divider'),
    hover: v('--WDS-surface-highlight'),
    pressed: v('--WDS-surface-pressed'),
    wash: v('--WDS-app-wash')
  });
}

// Home pane (no chat open): time-of-day greeting with a clock instead of a blank panel
function updateGreeting() {
  // Lives in the outer panel: WhatsApp re-renders its inner content box and drops foreign nodes.
  // theme.css centers greeting + content together.
  const panel = document.querySelector('[data-testid="intro-panel"]');
  if (!panel) return;
  let el = document.getElementById('wl-greeting');
  if (!el || !panel.contains(el)) {
    el = document.createElement('div');
    el.id = 'wl-greeting';
    el.innerHTML = '<div class="wl-clock"></div><div class="wl-hello"></div>';
    panel.prepend(el);
  }
  const now = new Date();
  const h = now.getHours();
  el.firstChild.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  el.lastChild.textContent = (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') +
    ' · ' + now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

// Mac-style icons: tag each icon wrapper with its <title> name; mac-icons.js CSS (gated on
// html[data-wl-macicons]) masks a replacement glyph onto tagged wrappers.
let macIconNames = null;
let macIconsOn = false;
function tagIcons(root) {
  if (!macIconsOn || !macIconNames || root.nodeType !== 1) return;
  for (const t of root.querySelectorAll('svg > title')) {
    const wrap = t.parentNode.parentNode;
    if (macIconNames.has(t.textContent)) wrap.setAttribute('data-wl-icon', t.textContent);
    else if (wrap.hasAttribute('data-wl-icon')) wrap.removeAttribute('data-wl-icon');
  }
}
function setMacIcons(on) {
  macIconsOn = on;
  document.documentElement.toggleAttribute('data-wl-macicons', on);
  if (on && document.body) tagIcons(document.body);
}
ipcRenderer.on('mac-icons', (event, on) => setMacIcons(on));

ipcRenderer.invoke('get-theme').then((theme) => {
  macIconNames = new Set(theme.icons.names);
  const iconStyle = document.createElement('style');
  iconStyle.textContent = theme.icons.css;
  const start = () => {
    document.head.appendChild(iconStyle);
    setMacIcons(theme.macIcons);
    if (!theme.css) return;
    themeCss = theme.css;
    applyTheme();
    sendThemeColors();
    // WhatsApp flips body.dark when its theme changes
    new MutationObserver(sendThemeColors).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    // ponytail: 5s poll re-attaches after React re-renders the home pane; a MutationObserver on #app would cost more
    updateGreeting();
    setInterval(() => { if (!document.hidden) updateGreeting(); }, 5000);
    // New stylesheets arrive lazily as WA loads features; rescan (debounced) when <head> changes
    let pending = null;
    new MutationObserver(() => {
      clearTimeout(pending);
      pending = setTimeout(applyTheme, 400);
    }).observe(document.head, { childList: true });
  };
  if (document.body) start();
  else window.addEventListener('DOMContentLoaded', start);
});

ipcRenderer.on('window-shape', (event, square) => {
  document.documentElement.toggleAttribute('data-wl-square', square);
});

contextBridge.exposeInMainWorld('waLinux', {
  showWindow: () => ipcRenderer.send('show-window'),
  isMuted: () => ipcRenderer.sendSync('is-muted')
});

// Inject into main world
try {
  webFrame.executeJavaScript(voipHookScript);
} catch (e) {
  console.error('Failed to inject voipHookScript:', e);
}

window.addEventListener('DOMContentLoaded', () => {
  // Tell main once WhatsApp is past its loading screen (chat list or QR login), for its boot watchdog
  const bootCheck = setInterval(() => {
    const app = document.getElementById('app');
    if (app && app.childElementCount && !document.querySelector('[data-testid="wa-web-loading-screen"]') &&
        app.querySelector('#pane-side, canvas, [data-ref]')) {
      clearInterval(bootCheck);
      ipcRenderer.send('wa-ready');
    }
  }, 1000);

  // Listen for title changes
  const titleElem = document.querySelector('title');
  if (titleElem) {
    const observer = new MutationObserver(() => {
      checkUnreadCount();
    });
    observer.observe(titleElem, { subtree: true, characterData: true, childList: true });
  }

  // Periodic check as fallback (title observer catches almost everything)
  setInterval(checkUnreadCount, 10000);

  // Hide desktop download upselling (look & feel lives in theme.css)
  const style = document.createElement('style');
  style.textContent = `
    /* Suppress "Download WhatsApp for Windows" upselling banners, download buttons, and toasts */
    [data-testid*="desktop-upsell"],
    [data-testid*="qrcode-banner"],
    [data-testid="desktop-upsell-chatlist-toastbar"],
    [data-testid="desktop-upsell-search-toastbar"],
    [data-testid="intro_panel_v2_title_card"] button,
    [data-testid="intro_panel_v2_title_card"] [role="button"] {
      display: none !important;
    }
    /* Separation bar between chat window and contacts list section */
    [data-testid="chatlist-resize-handle"] {
      cursor: col-resize !important;
    }
  `;
  document.head.appendChild(style);

  // Text Sanitizer: Ensure any dynamic text mentions of Windows upselling are clean.
  // Only walks nodes that changed, not the whole document on every mutation.
  const sanitizeUpsell = (root) => {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();
    for (; node; node = walker.nextNode()) {
      if (node.nodeValue && /windows/i.test(node.nodeValue)) {
        if (/Download WhatsApp for Windows|Get WhatsApp for Windows|WhatsApp for Windows/i.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/(?:Download|Get)\s+WhatsApp\s+for\s+Windows|WhatsApp\s+for\s+Windows/gi, 'WhatsApp');
        }
        if (/by downloading the Windows app/i.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/by downloading the Windows app/gi, '');
        } else if (/the Windows app/i.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/the Windows app/gi, 'WhatsApp');
        } else if (/Windows app/i.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/Windows app/gi, 'WhatsApp');
        }
      }
    }
  };
  sanitizeUpsell(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') sanitizeUpsell(r.target);
      else for (const n of r.addedNodes) { sanitizeUpsell(n); tagIcons(n); }
      // icon <title> text swapped in place (e.g. tab selected -> "-filled")
      const t = r.target.nodeName === 'title' ? r.target : r.target.parentNode;
      if (t && t.nodeName === 'title' && t.parentNode && t.parentNode.parentNode) tagIcons(t.parentNode.parentNode);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
});

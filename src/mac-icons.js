// Mac-style icon set: thin, rounded line icons in the spirit of SF Symbols (original drawings).
// Keys are the <title> WhatsApp Web puts inside each icon's <svg>. A "-filled" variant of every
// key is generated too (WhatsApp swaps to it for the selected tab), drawn filled like SF ".fill".
const ICONS = {
  // Navigation rail
  'wds-ic-chat': '<path d="M14.5 4.5h-8A2.5 2.5 0 0 0 4 7v5a2.5 2.5 0 0 0 2.5 2.5H7v2.8l3.2-2.8h4.3A2.5 2.5 0 0 0 17 12V7a2.5 2.5 0 0 0-2.5-2.5z"/><path d="M17 9.2h.6a2.4 2.4 0 0 1 2.4 2.4v3.9a2.4 2.4 0 0 1-2.4 2.4H17v2.4l-2.8-2.4h-2.6a2.4 2.4 0 0 1-2.2-1.4"/>',
  'ic-call': '<path d="M6.6 3.5h2.2l1.5 4-1.9 1.3a10.5 10.5 0 0 0 6.8 6.8l1.3-1.9 4 1.5v2.2a2.1 2.1 0 0 1-2.3 2.1C10.5 19 5 13.5 4.5 5.8a2.1 2.1 0 0 1 2.1-2.3z"/>',
  'wds-ic-status': '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.4 2.3"/><circle cx="12" cy="12" r="3.6"/>',
  'wds-ic-channels': '<circle cx="12" cy="12" r="1.9"/><path d="M8.6 8.6a4.8 4.8 0 0 0 0 6.8M15.4 8.6a4.8 4.8 0 0 1 0 6.8M5.7 5.7a8.9 8.9 0 0 0 0 12.6M18.3 5.7a8.9 8.9 0 0 1 0 12.6"/>',
  'wds-ic-communities': '<circle cx="12" cy="8.2" r="3"/><path d="M6.8 19a5.2 5.2 0 0 1 10.4 0"/><circle cx="5.4" cy="10.4" r="2"/><circle cx="18.6" cy="10.4" r="2"/><path d="M2.6 18.2a3.4 3.4 0 0 1 3.3-3.3M21.4 18.2a3.4 3.4 0 0 0-3.3-3.3"/>',
  'ic-filter': '<rect x="3.5" y="7" width="13.5" height="12" rx="2.4"/><path d="M7 4.5h10.6A2.4 2.4 0 0 1 20 6.9v9.6"/><path d="M3.8 16.4l3.7-3.6 3.3 3.2 1.9-1.8 4 3.8"/><circle cx="12.6" cy="10.6" r="1.2"/>',
  // Headers
  'wds-ic-new-chat': '<path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13"/><path d="M17.6 3.9a1.8 1.8 0 0 1 2.5 2.5l-7.6 7.6-3.2.8.8-3.2z"/>',
  'ic-more-vert': '<circle cx="12" cy="12" r="8.5"/><circle cx="8" cy="12" r=".5"/><circle cx="12" cy="12" r=".5"/><circle cx="16" cy="12" r=".5"/>',
  'ic-search': '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  'ic-add': '<path d="M12 5v14M5 12h14"/>',
  'ic-person-add': '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 19.5a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
  'ic-description': '<path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5M9 12.5h6M9 16h6"/>',
  // Chat list
  'ic-archive': '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5"/><path d="M5 9v8.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
  'ic-push-pin': '<path d="M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5z"/><path d="M12 13.5v7"/>',
  'ic-notifications-off': '<path d="M6 16.5h12l-1.5-2.2v-3.8a4.5 4.5 0 0 0-9 0v3.8z"/><path d="M10 19a2 2 0 0 0 4 0M4.5 4.5l15 15"/>',
  'ic-image': '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="M3.8 16.5l4.7-4.3 4 3.5 2.5-2 5.2 4.3"/>',
  'ic-arrow-drop-down': '<path d="M7.5 10l4.5 4.5 4.5-4.5"/>',
  'ic-location-on': '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  'ic-phone-callback': '<path d="M6.6 3.5h2.2l1.5 4-1.9 1.3a10.5 10.5 0 0 0 6.8 6.8l1.3-1.9 4 1.5v2.2a2.1 2.1 0 0 1-2.3 2.1C10.5 19 5 13.5 4.5 5.8a2.1 2.1 0 0 1 2.1-2.3z"/><path d="M20 4l-5 5M15 5v4h4"/>',
  'ic-lock': '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  // Composer & messages
  'ic-attach-file': '<path d="M20 11.5l-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.1-2.1l7.3-7.3"/>',
  'wds-ic-sticker-smiley': '<circle cx="12" cy="12" r="8.5"/><circle cx="9.2" cy="10" r=".5"/><circle cx="14.8" cy="10" r=".5"/><path d="M8.5 14a4 4 0 0 0 7 0"/>',
  'ic-mic': '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3"/>',
  'wds-ic-send': '<path d="M4 11.5l16-7.5-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>',
  'ic-download': '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8.5 12.5L12 16l3.5-3.5"/>'
};

function svgUri(body, filled) {
  const paint = filled ? 'fill="black" stroke="black"' : 'fill="none" stroke="black"';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${paint} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// CSS rules are gated on html[data-wl-macicons]; preload tags icon wrappers with data-wl-icon
function buildMacIcons() {
  const names = [];
  let css = '';
  for (const [name, body] of Object.entries(ICONS)) {
    for (const [key, filled] of [[name, false], [name + '-filled', true]]) {
      names.push(key);
      css += `html[data-wl-macicons] [data-wl-icon="${key}"] > svg{-webkit-mask:${svgUri(body, filled)} center/contain no-repeat;background-color:currentColor}\n`;
    }
  }
  // Mask goes on the <svg> itself (wrappers can be zero-size inline spans); hide WhatsApp's own glyph
  css += 'html[data-wl-macicons] [data-wl-icon] > svg > :not(title){display:none}\n';
  return { css, names };
}

module.exports = { buildMacIcons };

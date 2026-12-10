// Set di icone SVG in linea (tratto spesso e arrotondato, coerenti su Android e iPhone)

const BASE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
  coin: `<svg ${BASE}><circle cx="12" cy="12" r="9" fill="#facc15" stroke="#b45309"/><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" stroke="#92400e" stroke-width="2"/></svg>`,
  heart: `<svg ${BASE}><path d="M12 20.5s-7.5-4.8-9.2-9.1C1.4 8 3.6 4.5 7.1 4.5c2 0 3.7 1.1 4.9 2.6 1.2-1.5 2.9-2.6 4.9-2.6 3.5 0 5.7 3.5 4.3 6.9-1.7 4.3-9.2 9.1-9.2 9.1z" fill="#ef4444" stroke="#b91c1c"/></svg>`,
  heartEmpty: `<svg ${BASE}><path d="M12 20.5s-7.5-4.8-9.2-9.1C1.4 8 3.6 4.5 7.1 4.5c2 0 3.7 1.1 4.9 2.6 1.2-1.5 2.9-2.6 4.9-2.6 3.5 0 5.7 3.5 4.3 6.9-1.7 4.3-9.2 9.1-9.2 9.1z" fill="rgba(15,23,42,0.55)" stroke="rgba(255,255,255,0.28)"/></svg>`,
  pause: `<svg ${BASE}><rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/></svg>`,
  play: `<svg ${BASE}><path d="M7 5.2v13.6a1 1 0 0 0 1.5.85l10.8-6.8a1 1 0 0 0 0-1.7L8.5 4.35A1 1 0 0 0 7 5.2z" fill="currentColor"/></svg>`,
  settings: `<svg ${BASE}><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`,
  soundOn: `<svg ${BASE}><path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`,
  soundOff: `<svg ${BASE}><path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6"/></svg>`,
  wardrobe: `<svg ${BASE}><path d="M8.5 4.5l3.5 2 3.5-2 4 3.5-2.5 3.5-2-1V20H9v-9.5l-2 1L4.5 8z"/></svg>`,
  missions: `<svg ${BASE}><rect x="4.5" y="4" width="15" height="16" rx="2.5"/><path d="M8.5 9.5h7M8.5 13.5h5M8.5 17h3"/></svg>`,
  trophy: `<svg ${BASE}><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4.5a1.5 1.5 0 0 0 0 3H7M17 6h2.5a1.5 1.5 0 0 1 0 3H17M12 14v4M8.5 20h7"/></svg>`,
  shop: `<svg ${BASE}><path d="M4 9l1.5-5h13L20 9v2a3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-4 0V9z"/><path d="M5.5 13v7h13v-7"/></svg>`,
  share: `<svg ${BASE}><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/></svg>`,
  home: `<svg ${BASE}><path d="M3.5 10.5L12 3.5l8.5 7V20a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-9.5z"/><path d="M9.5 21v-6.5h5V21"/></svg>`,
  retry: `<svg ${BASE}><path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5"/><path d="M4 4v4.5h4.5"/></svg>`,
  lock: `<svg ${BASE}><rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  check: `<svg ${BASE}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  medalBronze: `<svg ${BASE}><circle cx="12" cy="14" r="6" fill="#d97706" stroke="#92400e"/><path d="M9 3.5l2 5M15 3.5l-2 5"/></svg>`,
  medalSilver: `<svg ${BASE}><circle cx="12" cy="14" r="6" fill="#cbd5e1" stroke="#64748b"/><path d="M9 3.5l2 5M15 3.5l-2 5"/></svg>`,
  medalGold: `<svg ${BASE}><circle cx="12" cy="14" r="6" fill="#facc15" stroke="#b45309"/><path d="M9 3.5l2 5M15 3.5l-2 5"/></svg>`,
  chevronLeft: `<svg ${BASE}><path d="M15 5l-7 7 7 7"/></svg>`,
  chevronRight: `<svg ${BASE}><path d="M9 5l7 7-7 7"/></svg>`,
  chevronDown: `<svg ${BASE}><path d="M6 9l6 6 6-6"/></svg>`,
  gift: `<svg ${BASE}><rect x="3.5" y="9" width="17" height="11" rx="2"/><path d="M12 9v11M3.5 13h17M12 9c-2 0-4-1.2-4-3a2 2 0 0 1 4 0c0-1.8 2-3 4-1.5 0 2.3-2 4.5-4 4.5z"/></svg>`,
  zap: `<svg ${BASE}><path d="M13 2.5L4.5 13.5h6.5l-1 8 9.5-11h-6.5l0-8z" fill="currentColor"/></svg>`,
  wind: `<svg ${BASE}><path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8a2 2 0 1 1-2 2"/></svg>`,
  alert: `<svg ${BASE}><path d="M12 3.5L2.5 19.5h19L12 3.5z" fill="#ef4444" stroke="#991b1b"/><path d="M12 10v4.5M12 17.5v.5" stroke="#ffffff"/></svg>`,
  skip: `<svg ${BASE}><path d="M5 6l7 6-7 6V6zM13 6l7 6-7 6V6z" fill="currentColor"/></svg>`,
  hand: `<svg ${BASE}><path d="M10 12V5.5a1.5 1.5 0 0 1 3 0V11l2.2-1a1.5 1.5 0 0 1 2 1.4v3.1c0 3-2.2 5.5-5.2 5.5h-1.5c-2.5 0-4.5-1.8-4.5-4.3v-3.2a1.5 1.5 0 0 1 3 0v1.5"/></svg>`,
  calendar: `<svg ${BASE}><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M12 12.6l1.1 2.2 2.4.3-1.8 1.6.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z" fill="#facc15" stroke="none"/></svg>`,
  target: `<svg ${BASE}><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>`,
  shield: `<svg ${BASE}><path d="M12 3l7.5 2.8v5.7c0 4.6-3.2 7.9-7.5 9-4.3-1.1-7.5-4.4-7.5-9V5.8z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/></svg>`,
  magnet: `<svg ${BASE}><path d="M6 3.5v8a6 6 0 0 0 12 0v-8"/><path d="M6 7.5h3.5M14.5 7.5H18"/></svg>`,
  gamepad: `<svg ${BASE}><rect x="3" y="7" width="18" height="10" rx="4"/><path d="M7.5 10v4M5.5 12h4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13" r="1" fill="currentColor"/></svg>`,
  fiamma: `<svg ${BASE}><path d="M12 2.5c2.5 3.2 5.5 5.6 5.5 10.2a5.5 5.5 0 1 1-11 0c0-2.6 1.2-4.7 2.4-6.3.4 1.6 1.5 2.4 2.6 2.4-1-2.1-.6-4.2.5-6.3z" fill="#f97316" stroke="#fde047"/></svg>`,
};

export function icon(name, cls = 'ico') {
  const svg = ICONS[name] || '';
  if (!svg) return '';
  return svg.replace('<svg ', `<svg class="${cls}" `);
}

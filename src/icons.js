const Icons = {
  person: '<circle cx="12" cy="4.6" r="2.6"/><path d="M12 7.2v7.3M12 14.5l-4 6.8M12 14.5l4 6.8M5.5 10.5l6.5-1.6 6.5 1.6"/>',
  hammer: '<path d="M13.5 3.5l7 7-2.5 2.5-7-7z"/><path d="M9.5 5.5l2-2"/><path d="M14.5 10.5L5 20a1.6 1.6 0 0 1-2.3-2.3l9.5-9.5"/>',
  gun: '<path d="M2 9h14l2-2h4v4h-3l-1 2h-5l-1.2 2.5"/><path d="M8.8 15.5L7.5 20H4.5l1.6-6"/><path d="M2 9v3h4"/><path d="M11 12v3"/>',
  flame: '<path d="M12 2.5c.8 3.6 5.5 6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.4-4 2.2-6 .9 1.2 1.5 2.2 1.6 3.4 1.3-2.2 1.9-5.3 1.7-8.4z"/><path d="M12 21a2.5 2.5 0 0 1-2.5-2.5c0-1.6 1.4-2.3 2.5-4 1.1 1.7 2.5 2.4 2.5 4A2.5 2.5 0 0 1 12 21z"/>',
  saw: '<rect x="2" y="9" width="7.5" height="7.5" rx="1.6"/><path d="M9.5 10.5h10.5a2.25 2.25 0 0 1 0 4.5H9.5"/><path d="M12 10.5V9.2M15 10.5V9.2M18 10.5V9.2M12 15v1.3M15 15v1.3M18 15v1.3"/><path d="M4 9V6.5h3.5"/>',
  laser: '<rect x="2" y="13" width="8" height="5.5" rx="1.2"/><path d="M4 18.5V21"/><path d="M10 15.7h2.5"/><path d="M12.5 15.7L21 5"/><circle cx="21" cy="5" r="1"/><path d="M17.5 3.5l1 1M21 9l1-.2"/>',
  spray: '<rect x="6.5" y="9" width="9" height="12.5" rx="2.2"/><path d="M8.5 9V6.2h5V9"/><path d="M10 6.2V4.2h2v2"/><path d="M15 4.6h.01M18 3.5h.01M17.5 6.5h.01M20.5 5.5h.01M20 8.5h.01"/>',
  stamp: '<path d="M9.5 3.5h5v4.2l-1.2 3h4.7a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4.7l-1.2-3z"/><path d="M5 20.5h14"/>',
  termite: '<ellipse cx="12" cy="15" rx="3.4" ry="5.5"/><circle cx="12" cy="7" r="2.3"/><path d="M8.7 12.5l-4-1.8M8.6 15H3.8M8.7 17.5l-4 1.8M15.3 12.5l4-1.8M15.4 15h4.8M15.3 17.5l4 1.8M11 4.9L9.5 2.8M13 4.9l1.5-2.1"/>',
  bomb: '<rect x="4" y="10" width="13" height="10" rx="2"/><path d="M7.5 10V8M13.5 10V8"/><circle cx="10.5" cy="15" r="1.8"/><path d="M17 12.5h1.5a3 3 0 0 0 0-6H16"/><path d="M18.5 3.5l1-1M21 5.5l1.2-.4M20.5 2.2l.3-1.2"/>',
  shatter: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M11 10L3 7M11 10l3.5-7M11 10l10 2.5M11 10l-2 11M11 10l6.5 11M6 15.5l3.4-.8"/>',
  reset: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4"/><path d="M3.5 3.5v4.9h4.9"/>',
  save: '<path d="M3.5 8h3.2l1.8-2.7h7l1.8 2.7h3.2v11.2H3.5z"/><circle cx="12" cy="13.3" r="3.6"/>',
  sound: '<path d="M4 9.2h3.8L13 5v14l-5.2-4.2H4z"/><path d="M16.2 9.2a4 4 0 0 1 0 5.6M18.8 6.5a7.8 7.8 0 0 1 0 11"/>',
  muted: '<path d="M4 9.2h3.8L13 5v14l-5.2-4.2H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
  hide: '<path d="M6 9l6 6 6-6"/>',
  exit: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
};

function iconSvg(name) {
  return `<svg viewBox="0 0 24 24">${Icons[name]}</svg>`;
}

function iconImage(name, color, px) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${Icons[name]}</svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return img;
}

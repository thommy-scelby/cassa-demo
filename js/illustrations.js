// Illustrazioni degli articoli: SVG vettoriali a colori piatti, disegnati per la cassa.
// Sono statici e fidati (nessun dato dell'utente). Ognuno ha il proprio sfondo pastello.
const S = (bg, body) =>
  `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">` +
  `<rect width="160" height="100" fill="${bg}"/>${body}</svg>`;

export const ILLUSTRATIONS = {
  caffe: S("#FFF1E0", `
    <circle cx="128" cy="22" r="26" fill="#FFE2BF"/><circle cx="24" cy="84" r="20" fill="#FFE9CF"/>
    <ellipse cx="78" cy="78" rx="40" ry="7" fill="#E6C9A8"/>
    <path d="M48 44h60v10a30 30 0 0 1-30 30 30 30 0 0 1-30-30z" fill="#fff"/>
    <path d="M108 50h6a9 9 0 0 1 0 18h-9" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="78" cy="44" rx="30" ry="6" fill="#5B3A29"/><ellipse cx="78" cy="43" rx="22" ry="3.5" fill="#7A4E36"/>
    <path d="M66 32c-4-5 4-8 0-14M78 32c-4-5 4-8 0-14M90 32c-4-5 4-8 0-14" fill="none" stroke="#C99A6B" stroke-width="3" stroke-linecap="round"/>`),

  cappuccino: S("#FDE8DA", `
    <circle cx="30" cy="24" r="24" fill="#FBD6BE"/><circle cx="136" cy="80" r="22" fill="#FBDDC9"/>
    <ellipse cx="80" cy="80" rx="46" ry="7" fill="#E7B99C"/>
    <path d="M44 38h72v12a36 34 0 0 1-72 0z" fill="#fff"/>
    <path d="M116 44h6a10 10 0 0 1 0 20h-10" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="80" cy="38" rx="36" ry="8" fill="#C98E63"/><ellipse cx="80" cy="38" rx="29" ry="5.5" fill="#F4E4D0"/>
    <path d="M80 41c-9-6-12-10-9-13 3-2 7 0 9 3 2-3 6-5 9-3 3 3 0 7-9 13z" fill="#C98E63"/>`),

  cornetto: S("#FFF4D6", `
    <circle cx="126" cy="24" r="26" fill="#FFE7A8"/><circle cx="22" cy="80" r="18" fill="#FFEDBD"/>
    <ellipse cx="80" cy="82" rx="46" ry="6" fill="#EBCB8A" opacity=".7"/>
    <path d="M28 66c-10-2-14-14-6-22 8-3 12 6 10 14z" fill="#D9892F"/>
    <path d="M132 66c10-2 14-14 6-22-8-3-12 6-10 14z" fill="#D9892F"/>
    <path d="M30 64c0-26 22-40 50-40s50 14 50 40c-12 6-22 2-27-8-6 8-16 12-23 12s-17-4-23-12c-5 10-15 14-27 8z" fill="#EDA24A"/>
    <path d="M62 30c-4 10-4 20 0 30M80 26v38M98 30c4 10 4 20 0 30" fill="none" stroke="#C67A26" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M44 44c8-8 18-12 30-14" fill="none" stroke="#FAD08C" stroke-width="4" stroke-linecap="round"/>`),

  panino: S("#E8F5E3", `
    <circle cx="132" cy="22" r="24" fill="#D3EDC9"/><circle cx="24" cy="80" r="20" fill="#DCF0D3"/>
    <path d="M40 46c0-18 18-28 40-28s40 10 40 28z" fill="#E9A23B"/>
    <g fill="#FBE7BE"><ellipse cx="62" cy="30" rx="3.5" ry="2"/><ellipse cx="80" cy="25" rx="3.5" ry="2"/><ellipse cx="98" cy="31" rx="3.5" ry="2"/></g>
    <path d="M36 50q8 8 16 0t16 0 16 0 16 0 16 0 8 0v4H36z" fill="#58B34A"/>
    <rect x="38" y="54" width="84" height="7" rx="3.5" fill="#E5483B"/>
    <path d="M38 61h84l-8 8-12-5-12 5-12-5-12 5-12-5-8 5z" fill="#FFC93C"/>
    <rect x="38" y="66" width="84" height="8" rx="4" fill="#7A4630"/>
    <path d="M40 76h80v2a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8z" fill="#E9A23B"/>`),

  insalata: S("#E6F6EA", `
    <circle cx="28" cy="24" r="22" fill="#D2EEDA"/><circle cx="136" cy="78" r="22" fill="#D9F0E0"/>
    <circle cx="66" cy="46" r="17" fill="#4FB063"/><circle cx="90" cy="42" r="19" fill="#6BC47A"/><circle cx="110" cy="52" r="14" fill="#3E9C55"/><circle cx="52" cy="54" r="12" fill="#6BC47A"/>
    <path d="M70 40c6 4 12 4 18 0M92 36c4 5 10 6 14 4" fill="none" stroke="#2F8246" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="80" cy="52" r="7" fill="#E5483B"/><circle cx="101" cy="58" r="5.5" fill="#F06A55"/><circle cx="62" cy="60" r="5" fill="#FFD25A"/>
    <path d="M32 58h96a48 30 0 0 1-96 0z" fill="#fff"/>
    <path d="M32 58h96" stroke="#DDDDE6" stroke-width="3"/>`),

  pizza: S("#FFE9E4", `
    <circle cx="130" cy="24" r="24" fill="#FFD3C9"/><circle cx="24" cy="78" r="20" fill="#FFDDD5"/>
    <path d="M80 90L36 24q44-20 88 0z" fill="#D88A3C"/>
    <path d="M80 82L43 28q37-15 74 0z" fill="#FFC83D"/>
    <circle cx="68" cy="38" r="7" fill="#D93B3B"/><circle cx="92" cy="40" r="7" fill="#D93B3B"/><circle cx="80" cy="58" r="7" fill="#D93B3B"/>
    <circle cx="66" cy="36" r="1.8" fill="#B52929"/><circle cx="94" cy="38" r="1.8" fill="#B52929"/><circle cx="82" cy="56" r="1.8" fill="#B52929"/>
    <path d="M58 50l5 2M98 52l-5 3M78 32l4 3" stroke="#3E9C55" stroke-width="3" stroke-linecap="round"/>
    <path d="M36 24q44-20 88 0" fill="none" stroke="#B8702A" stroke-width="5" stroke-linecap="round"/>`),

  acqua: S("#E3F1FF", `
    <circle cx="124" cy="26" r="24" fill="#C9E3FB"/><circle cx="26" cy="76" r="20" fill="#D4E9FC"/>
    <rect x="68" y="10" width="24" height="12" rx="4" fill="#5B4BF0"/>
    <path d="M70 22h20l8 14v46a8 8 0 0 1-8 8H70a8 8 0 0 1-8-8V36z" fill="#9CCDF5" opacity=".95"/>
    <path d="M62 52h36v18H62z" fill="#fff"/>
    <path d="M66 61q4-5 8 0t8 0 8 0 4 0" fill="none" stroke="#4361EE" stroke-width="3" stroke-linecap="round"/>
    <path d="M70 36v10" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    <path d="M118 62c-5 7-8 11-8 15a8 8 0 0 0 16 0c0-4-3-8-8-15z" fill="#6BB4F0"/>`),

  vino: S("#F3E6FA", `
    <circle cx="26" cy="26" r="22" fill="#E6CFF3"/><circle cx="136" cy="78" r="22" fill="#ECD9F6"/>
    <path d="M74 6h12v22c0 6 8 10 8 20v38a4 4 0 0 1-4 4H70a4 4 0 0 1-4-4V48c0-10 8-14 8-20z" fill="#3A2A4F"/>
    <rect x="66" y="54" width="28" height="24" fill="#F7EFE0"/>
    <path d="M73 66h14M75 61h10M75 71h10" stroke="#9B4DE8" stroke-width="2" stroke-linecap="round"/>
    <rect x="74" y="6" width="12" height="7" rx="2" fill="#9B4DE8"/>
    <path d="M110 46h22l-3 20a8 10 0 0 1-16 0z" fill="#fff" opacity=".9"/>
    <path d="M112 56h18l-1 10a8 10 0 0 1-16 0z" fill="#B8325A"/>
    <path d="M121 76v10M113 88h16" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),

  menu: S("#EAE6FF", `
    <circle cx="130" cy="24" r="24" fill="#D7CCFA"/><circle cx="26" cy="78" r="20" fill="#DFD7FB"/>
    <circle cx="80" cy="52" r="34" fill="#fff"/><circle cx="80" cy="52" r="26" fill="none" stroke="#DDDDE6" stroke-width="2"/>
    <circle cx="80" cy="52" r="15" fill="#5B4BF0"/><circle cx="80" cy="52" r="15" fill="none" stroke="#9B4DE8" stroke-width="3" stroke-dasharray="4 5"/>
    <path d="M76 50l3 3 6-7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M30 30v18a4 4 0 0 0 8 0V30M34 30v52" fill="none" stroke="#0A082D" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M128 30c-6 6-6 18-6 26h6v26" fill="none" stroke="#0A082D" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`),
};

import type { GameEvent, GameState, ShopPack } from '../data/types';

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function renderBossOwner(state: GameState, isBbq: boolean): string {
  const { sanity, cash, hygiene } = state.stats;
  const stressed = sanity < 35;
  const rich = cash >= 65;
  const dirty = hygiene < 35;
  const flipped = state.lastResolution?.action === 'flip';

  const apronColor = isBbq ? '#DC2626' : '#F59E0B';
  const headY = 124;

  let eyes = `
    <circle cx="98" cy="${headY - 2}" r="3.2" fill="#1F1B18"/>
    <circle cx="114" cy="${headY - 2}" r="3.2" fill="#1F1B18"/>
  `;
  let mouth = `<path d="M100 ${headY + 9} Q106 ${headY + 14} 112 ${headY + 9}" stroke="#1F1B18" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;

  if (flipped) {
    eyes = `
      <line x1="92" y1="${headY - 7}" x2="102" y2="${headY - 1}" stroke="#1F1B18" stroke-width="2.8"/>
      <line x1="120" y1="${headY - 7}" x2="110" y2="${headY - 1}" stroke="#1F1B18" stroke-width="2.8"/>
      <circle cx="98" cy="${headY + 1}" r="2.6" fill="#EF4444"/>
      <circle cx="114" cy="${headY + 1}" r="2.6" fill="#EF4444"/>
    `;
    mouth = `<ellipse cx="106" cy="${headY + 11}" rx="6.5" ry="5" fill="#1F1B18"/>`;
  } else if (rich) {
    eyes = `
      <rect x="91" y="${headY - 7}" width="13" height="9" rx="2.5" fill="#1F1B18"/>
      <rect x="108" y="${headY - 7}" width="13" height="9" rx="2.5" fill="#1F1B18"/>
      <line x1="104" y1="${headY - 3}" x2="108" y2="${headY - 3}" stroke="#1F1B18" stroke-width="2.5"/>
      <line x1="94" y1="${headY - 5}" x2="98" y2="${headY - 1}" stroke="#FDE047" stroke-width="1.8"/>
      <line x1="111" y1="${headY - 5}" x2="115" y2="${headY - 1}" stroke="#FDE047" stroke-width="1.8"/>
    `;
    mouth = `<path d="M99 ${headY + 8} Q106 ${headY + 16} 114 ${headY + 8}" stroke="#1F1B18" stroke-width="2.8" fill="#FFF" stroke-linecap="round"/>`;
  } else if (stressed) {
    eyes = `
      <path d="M94 ${headY - 4} L101 ${headY} L94 ${headY + 2}" stroke="#1F1B18" stroke-width="2.4" fill="none"/>
      <path d="M118 ${headY - 4} L111 ${headY} L118 ${headY + 2}" stroke="#1F1B18" stroke-width="2.4" fill="none"/>
      <ellipse cx="98" cy="${headY + 4}" rx="4.5" ry="2" fill="#94A3B8" opacity="0.65"/>
      <ellipse cx="114" cy="${headY + 4}" rx="4.5" ry="2" fill="#94A3B8" opacity="0.65"/>
    `;
    mouth = `<path d="M99 ${headY + 12} Q106 ${headY + 6} 113 ${headY + 12}" stroke="#1F1B18" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  }

  const sweatDrop =
    stressed || dirty
      ? `<path class="anim-float" d="M126 ${headY - 14} C129 ${headY - 8} 131 ${headY - 4} 126 ${headY - 2} C121 ${headY - 4} 123 ${headY - 8} 126 ${headY - 14} Z" fill="#38BDF8" stroke="#1F1B18" stroke-width="1.6"/>`
      : '';

  const headwear = isBbq
    ? `<rect x="86" y="${headY - 22}" width="40" height="8" rx="3" fill="#EF4444" stroke="#1F1B18" stroke-width="2.2"/>
       <path d="M124 ${headY - 18} L134 ${headY - 12} L130 ${headY - 8} L123 ${headY - 14} Z" fill="#EF4444" stroke="#1F1B18" stroke-width="1.8"/>`
    : `<path d="M88 ${headY - 16} Q106 ${headY - 30} 124 ${headY - 16} Z" fill="#1F1B18"/>
       <rect x="84" y="${headY - 18}" width="44" height="5" rx="2" fill="#F59E0B" stroke="#1F1B18" stroke-width="2"/>`;

  return `
    <g class="owner-bob">
      <path d="M78 186 C78 152 134 152 134 186 Z" fill="#FFFDF8" stroke="#1F1B18" stroke-width="2.8"/>
      <path d="M88 158 L124 158 L127 186 L85 186 Z" fill="${apronColor}" stroke="#1F1B18" stroke-width="2.4"/>
      <text x="106" y="175" text-anchor="middle" font-size="10" font-weight="900" fill="#1F1B18">老板</text>
      <circle cx="106" cy="${headY}" r="21" fill="#FDE1C4" stroke="#1F1B18" stroke-width="2.8"/>
      ${headwear}
      ${eyes}
      ${mouth}
      <circle cx="92" cy="${headY + 5}" r="3.5" fill="#FB7185" opacity="0.45"/>
      <circle cx="120" cy="${headY + 5}" r="3.5" fill="#FB7185" opacity="0.45"/>
      ${sweatDrop}
    </g>
  `;
}

function renderNpcCharacter(event: GameEvent | null): string {
  if (!event) return '';
  const cx = 294;
  const cy = 132;

  const shirtPalette: Record<string, string> = {
    influencer: '#EC4899',
    landlord: '#F59E0B',
    inspector: '#2563EB',
    rider: '#FACC15',
    auntie: '#A855F7',
    office_lady: '#F43F5E',
    uncle: '#0D9488',
    staff: '#10B981',
    rival: '#EF4444',
    vip: '#1E293B',
    supplier: '#64748B',
    student: '#0EA5E9',
    cat: '#FB923C',
  };

  const shirt = shirtPalette[event.avatarKey] ?? '#6366F1';

  if (event.avatarKey === 'cat') {
    return `
      <g class="npc-enter">
        <ellipse cx="${cx}" cy="172" rx="26" ry="20" fill="#FB923C" stroke="#1F1B18" stroke-width="2.8"/>
        <circle cx="${cx}" cy="142" r="22" fill="#FDBA74" stroke="#1F1B18" stroke-width="2.8"/>
        <polygon points="${cx - 19},128 ${cx - 12},110 ${cx - 3},124" fill="#FB923C" stroke="#1F1B18" stroke-width="2.5"/>
        <polygon points="${cx + 19},128 ${cx + 12},110 ${cx + 3},124" fill="#FB923C" stroke="#1F1B18" stroke-width="2.5"/>
        <circle cx="${cx - 8}" cy="141" r="3.4" fill="#1F1B18"/>
        <circle cx="${cx + 8}" cy="141" r="3.4" fill="#1F1B18"/>
        <path d="M${cx - 5} 148 Q${cx} 153 ${cx + 5} 148" stroke="#1F1B18" stroke-width="2.4" fill="none"/>
        <line x1="${cx - 28}" y1="144" x2="${cx - 15}" y2="146" stroke="#1F1B18" stroke-width="2"/>
        <line x1="${cx + 28}" y1="144" x2="${cx + 15}" y2="146" stroke="#1F1B18" stroke-width="2"/>
        <text x="${cx + 26}" y="114" font-size="16">🐾</text>
      </g>
    `;
  }

  let hairBack = '';
  let accessory = '';

  if (event.avatarKey === 'office_lady') {
    hairBack = `
      <path d="M${cx - 24} ${cy - 4} Q${cx - 24} ${cy - 28} ${cx} ${cy - 26} Q${cx + 24} ${cy - 28} ${cx + 24} ${cy - 4} L${cx + 25} ${cy + 18} Q${cx + 18} ${cy + 22} ${cx + 14} ${cy + 14} L${cx - 14} ${cy + 14} Q${cx - 18} ${cy + 22} ${cx - 25} ${cy + 18} Z" fill="#292524" stroke="#1F1B18" stroke-width="2.2"/>
    `;
    accessory = `
      <path d="M${cx - 18} ${cy - 10} Q${cx} ${cy - 24} ${cx + 18} ${cy - 10} Q${cx + 6} ${cy - 14} ${cx - 4} ${cy - 8} Z" fill="#292524"/>
      <circle cx="${cx - 20}" cy="${cy + 6}" r="3" fill="#FDE047" stroke="#1F1B18" stroke-width="1.4"/>
      <circle cx="${cx + 20}" cy="${cy + 6}" r="3" fill="#FDE047" stroke="#1F1B18" stroke-width="1.4"/>
    `;
  } else if (event.avatarKey === 'uncle') {
    accessory = `
      <path d="M${cx - 18} ${cy - 12} Q${cx} ${cy - 22} ${cx + 18} ${cy - 12} Z" fill="#94A3B8" stroke="#1F1B18" stroke-width="1.8"/>
      <rect x="${cx - 14}" y="${cy - 6}" width="11" height="7" rx="2" fill="none" stroke="#1F1B18" stroke-width="2"/>
      <rect x="${cx + 3}" y="${cy - 6}" width="11" height="7" rx="2" fill="none" stroke="#1F1B18" stroke-width="2"/>
      <line x1="${cx - 3}" y1="${cy - 2}" x2="${cx + 3}" y2="${cy - 2}" stroke="#1F1B18" stroke-width="2"/>
      <path d="M${cx - 8} ${cy + 7} Q${cx} ${cy + 3} ${cx + 8} ${cy + 7}" stroke="#475569" stroke-width="3" fill="none" stroke-linecap="round"/>
    `;
  } else if (event.avatarKey === 'influencer') {
    hairBack = `<ellipse cx="${cx}" cy="${cy + 4}" rx="25" ry="22" fill="#4C1D95" stroke="#1F1B18" stroke-width="2.2"/>`;
    accessory = `
      <rect x="${cx - 17}" y="${cy - 7}" width="14" height="9" rx="3" fill="#EC4899" stroke="#1F1B18" stroke-width="2"/>
      <rect x="${cx + 3}" y="${cy - 7}" width="14" height="9" rx="3" fill="#EC4899" stroke="#1F1B18" stroke-width="2"/>
      <circle cx="${cx - 34}" cy="${cy - 8}" r="11" fill="none" stroke="#F8FAFC" stroke-width="3.5"/>
      <circle cx="${cx - 34}" cy="${cy - 8}" r="11" fill="none" stroke="#1F1B18" stroke-width="1.4"/>
      <line x1="${cx - 34}" y1="${cy + 3}" x2="${cx - 34}" y2="184" stroke="#1F1B18" stroke-width="2.5"/>
    `;
  } else if (event.avatarKey === 'inspector') {
    accessory = `
      <path d="M${cx - 22} ${cy - 14} L${cx + 22} ${cy - 14} L${cx + 16} ${cy - 28} L${cx - 16} ${cy - 28} Z" fill="#1D4ED8" stroke="#1F1B18" stroke-width="2.4"/>
      <circle cx="${cx}" cy="${cy - 21}" r="3.5" fill="#FACC15"/>
    `;
  } else if (event.avatarKey === 'landlord') {
    accessory = `
      <path d="M${cx - 14} 162 Q${cx} 174 ${cx + 14} 162" stroke="#FACC15" stroke-width="4.5" fill="none"/>
      <path d="M${cx - 14} 162 Q${cx} 174 ${cx + 14} 162" stroke="#1F1B18" stroke-width="1.2" fill="none" stroke-dasharray="3 2"/>
    `;
  } else if (event.avatarKey === 'rider') {
    accessory = `
      <path d="M${cx - 22} ${cy - 4} A22 22 0 0 1 ${cx + 22} ${cy - 4} Z" fill="#FACC15" stroke="#1F1B18" stroke-width="2.5"/>
      <path d="M${cx - 14} ${cy - 20} L${cx - 18} ${cy - 30}" stroke="#1F1B18" stroke-width="3" stroke-linecap="round"/>
      <path d="M${cx + 14} ${cy - 20} L${cx + 18} ${cy - 30}" stroke="#1F1B18" stroke-width="3" stroke-linecap="round"/>
    `;
  } else if (event.avatarKey === 'auntie') {
    accessory = `
      <circle cx="${cx - 18}" cy="${cy - 12}" r="9" fill="#475569" stroke="#1F1B18" stroke-width="2.2"/>
      <circle cx="${cx}" cy="${cy - 21}" r="11" fill="#475569" stroke="#1F1B18" stroke-width="2.2"/>
      <circle cx="${cx + 18}" cy="${cy - 12}" r="9" fill="#475569" stroke="#1F1B18" stroke-width="2.2"/>
    `;
  } else if (event.avatarKey === 'vip') {
    accessory = `
      <polygon points="${cx - 6},158 ${cx + 6},158 ${cx},182" fill="#EF4444" stroke="#1F1B18" stroke-width="1.8"/>
      <rect x="${cx - 15}" y="${cy - 7}" width="12" height="7" rx="2" fill="none" stroke="#F59E0B" stroke-width="2.2"/>
      <rect x="${cx + 3}" y="${cy - 7}" width="12" height="7" rx="2" fill="none" stroke="#F59E0B" stroke-width="2.2"/>
    `;
  } else {
    accessory = `<path d="M${cx - 18} ${cy - 12} Q${cx} ${cy - 28} ${cx + 18} ${cy - 12} Z" fill="#1F1B18"/>`;
  }

  let face = `
    <circle cx="${cx - 7}" cy="${cy - 1}" r="2.8" fill="#1F1B18"/>
    <circle cx="${cx + 7}" cy="${cy - 1}" r="2.8" fill="#1F1B18"/>
    <path d="M${cx - 6} ${cy + 9} Q${cx} ${cy + 13} ${cx + 6} ${cy + 9}" stroke="#1F1B18" stroke-width="2.4" fill="none"/>
  `;
  if (event.mood === 'angry') {
    face = `
      <line x1="${cx - 12}" y1="${cy - 6}" x2="${cx - 3}" y2="${cy - 2}" stroke="#1F1B18" stroke-width="2.6"/>
      <line x1="${cx + 12}" y1="${cy - 6}" x2="${cx + 3}" y2="${cy - 2}" stroke="#1F1B18" stroke-width="2.6"/>
      <circle cx="${cx - 7}" cy="${cy}" r="2.5" fill="#1F1B18"/>
      <circle cx="${cx + 7}" cy="${cy}" r="2.5" fill="#1F1B18"/>
      <path d="M${cx - 7} ${cy + 11} Q${cx} ${cy + 5} ${cx + 7} ${cy + 11}" stroke="#1F1B18" stroke-width="2.6" fill="none"/>
    `;
  } else if (event.mood === 'smug') {
    face = `
      <line x1="${cx - 11}" y1="${cy - 2}" x2="${cx - 4}" y2="${cy - 2}" stroke="#1F1B18" stroke-width="2.8"/>
      <line x1="${cx + 4}" y1="${cy - 2}" x2="${cx + 11}" y2="${cy - 2}" stroke="#1F1B18" stroke-width="2.8"/>
      <path d="M${cx - 4} ${cy + 9} Q${cx + 4} ${cy + 13} ${cx + 9} ${cy + 6}" stroke="#1F1B18" stroke-width="2.5" fill="none"/>
    `;
  } else if (event.mood === 'panic') {
    face = `
      <circle cx="${cx - 7}" cy="${cy - 1}" r="4.5" fill="#FFF" stroke="#1F1B18" stroke-width="2"/>
      <circle cx="${cx + 7}" cy="${cy - 1}" r="4.5" fill="#FFF" stroke="#1F1B18" stroke-width="2"/>
      <circle cx="${cx - 7}" cy="${cy - 1}" r="1.6" fill="#1F1B18"/>
      <circle cx="${cx + 7}" cy="${cy - 1}" r="1.6" fill="#1F1B18"/>
      <ellipse cx="${cx}" cy="${cy + 10}" rx="5" ry="6" fill="#1F1B18"/>
    `;
  }

  const moodBadgeMap: Record<GameEvent['mood'], string> = {
    angry: '💢',
    smug: '😏',
    panic: '😱',
    weird: '🤪',
    rich: '💰',
    calm: '💬',
  };

  return `
    <g class="npc-enter">
      ${hairBack}
      <path d="M${cx - 28} 190 C${cx - 28} 154 ${cx + 28} 154 ${cx + 28} 190 Z" fill="${shirt}" stroke="#1F1B18" stroke-width="2.8"/>
      <circle cx="${cx}" cy="${cy}" r="20" fill="#FDE1C4" stroke="#1F1B18" stroke-width="2.8"/>
      ${accessory}
      ${face}
      <g class="anim-float">
        <rect x="${cx + 18}" y="${cy - 34}" width="28" height="24" rx="8" fill="#FFFDF8" stroke="#1F1B18" stroke-width="2.2"/>
        <text x="${cx + 32}" y="${cy - 17}" text-anchor="middle" font-size="13">${event.boss ? '🚨' : moodBadgeMap[event.mood]}</text>
      </g>
    </g>
  `;
}

export function renderShopScene(
  state: GameState,
  pack: ShopPack,
  event: GameEvent | null
): string {
  const isBbq = pack.sceneType === 'bbq';
  const isNight = state.weather === 'night';
  const isRain = state.weather === 'rain';
  const isHot = state.weather === 'hot';
  const lowHygiene = state.stats.hygiene < 38;
  const highRep = state.stats.rep >= 65;
  const lowCash = state.stats.cash < 20;
  const sp = pack.sponsor;

  const skyFill = isNight
    ? pack.palette.sceneSkyNight
    : isRain
      ? '#CBD5E1'
      : isHot
        ? '#FED7AA'
        : pack.palette.sceneSkyDay;

  // Player's custom shop name always owns the storefront unless B2B sponsor is explicitly enabled!
  const awningText =
    sp.enabled && sp.awningText
      ? `★ ${sp.awningText}`
      : `${state.shopName} · ${isBbq ? '炭火营业中' : '手作营业中'}`;

  const stripeA = sp.enabled && sp.accentColor ? sp.accentColor : pack.palette.awningStripeA;
  const awningStripes = Array.from({ length: 10 }, (_, i) => {
    const x = i * 40;
    const fill = i % 2 === 0 ? stripeA : pack.palette.awningStripeB;
    return `<path d="M${x} 42 L${x + 40} 42 L${x + 40} 64 Q${x + 20} 73 ${x} 64 Z" fill="${fill}" stroke="#1F1B18" stroke-width="2.2"/>`;
  }).join('');

  const weatherFx = isRain
    ? `<g class="rain-fx" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" opacity="0.7">
         <line x1="35" y1="68" x2="22" y2="110"/><line x1="115" y1="74" x2="102" y2="118"/>
         <line x1="210" y1="70" x2="196" y2="112"/><line x1="320" y1="72" x2="306" y2="118"/>
         <line x1="370" y1="80" x2="358" y2="124"/>
       </g>`
    : isNight
      ? `<g fill="#FDE047" opacity="0.9">
           <circle cx="34" cy="84" r="2.2"/><circle cx="176" cy="80" r="1.8"/>
           <circle cx="256" cy="88" r="2.4"/><circle cx="366" cy="82" r="2"/>
         </g>`
      : isHot
        ? `<g class="anim-pulse">
             <circle cx="356" cy="90" r="15" fill="#F97316" stroke="#1F1B18" stroke-width="2.2"/>
             <circle cx="356" cy="90" r="21" fill="none" stroke="#F97316" stroke-width="2" stroke-dasharray="5 5"/>
           </g>`
        : `<circle cx="356" cy="90" r="14" fill="#FDE047" stroke="#1F1B18" stroke-width="2.2"/>`;

  const queueSilhouettes = highRep
    ? `<g opacity="0.28" fill="#1F1B18">
         <circle cx="215" cy="140" r="9"/><path d="M204 172 C204 152 226 152 226 172 Z"/>
         <circle cx="242" cy="142" r="9"/><path d="M231 172 C231 152 253 152 253 172 Z"/>
       </g>
       <g class="anim-float">
         <rect x="198" y="70" width="68" height="20" rx="10" fill="#EF4444" stroke="#1F1B18" stroke-width="2"/>
         <text x="232" y="84" text-anchor="middle" font-size="10" font-weight="900" fill="#FFF">🔥排队爆单</text>
       </g>`
    : '';

  const fliesFx = lowHygiene
    ? `<g class="fly-buzz">
         <circle cx="164" cy="124" r="3" fill="#1F1B18"/>
         <ellipse cx="161" cy="121" rx="3" ry="1.8" fill="#FFF" opacity="0.8"/>
         <circle cx="186" cy="140" r="2.8" fill="#1F1B18"/>
         <ellipse cx="189" cy="137" rx="3" ry="1.8" fill="#FFF" opacity="0.8"/>
         <rect x="132" y="102" width="64" height="19" rx="9" fill="#84CC16" stroke="#1F1B18" stroke-width="1.8"/>
         <text x="164" y="115" text-anchor="middle" font-size="9.5" font-weight="900" fill="#1F1B18">🪰卫生告急</text>
       </g>`
    : '';

  const lowCashBadge = lowCash
    ? `<g class="anim-flicker">
         <rect x="16" y="74" width="76" height="20" rx="6" fill="#FEE2E2" stroke="#DC2626" stroke-width="2"/>
         <text x="54" y="88" text-anchor="middle" font-size="10" font-weight="900" fill="#DC2626">⚡电费告急</text>
       </g>`
    : '';

  // Reaction particle burst on last action
  let reactionFx = '';
  if (state.lastResolution) {
    if (state.lastResolution.action === 'flip') {
      reactionFx = `<g class="burst-pop">
        <text x="165" y="114" font-size="22">💥</text>
        <text x="218" y="106" font-size="18">🔥</text>
        <text x="132" y="96" font-size="18">💢</text>
      </g>`;
    } else if ((state.lastResolution.deltas.cash ?? 0) >= 8) {
      reactionFx = `<g class="burst-pop">
        <text x="150" y="112" font-size="18">💸</text>
        <text x="195" y="100" font-size="18">✨</text>
      </g>`;
    }
  }

  const brandShort = sp.enabled && sp.brandName ? sp.brandName.slice(0, 4) : '';
  const brandColor = sp.enabled && sp.accentColor ? sp.accentColor : '#16A34A';

  const counterProps = isBbq
    ? `
      <!-- Hanging Red Lanterns for Night Market Vibe -->
      <ellipse cx="46" cy="84" rx="11" ry="14" fill="#DC2626" stroke="#1F1B18" stroke-width="2"/>
      <rect x="41" y="68" width="10" height="4" fill="#FACC15" stroke="#1F1B18" stroke-width="1.4"/>
      <ellipse cx="348" cy="84" rx="11" ry="14" fill="#DC2626" stroke="#1F1B18" stroke-width="2"/>
      <rect x="343" y="68" width="10" height="4" fill="#FACC15" stroke="#1F1B18" stroke-width="1.4"/>
      <!-- Branded Cooler Fridge -->
      <rect x="16" y="120" width="44" height="58" rx="5" fill="#F8FAFC" stroke="#1F1B18" stroke-width="2.4"/>
      <rect x="20" y="124" width="36" height="16" rx="2" fill="${brandColor}"/>
      <text x="38" y="135" text-anchor="middle" font-size="7.5" font-weight="900" fill="#FFF">${escapeXml(brandShort || '冰啤')}</text>
      <rect x="23" y="145" width="9" height="24" rx="2" fill="#16A34A" stroke="#1F1B18" stroke-width="1.6"/>
      <rect x="34" y="145" width="9" height="24" rx="2" fill="#15803D" stroke="#1F1B18" stroke-width="1.6"/>
      <rect x="45" y="148" width="8" height="21" rx="2" fill="#EAB308" stroke="#1F1B18" stroke-width="1.6"/>
      <!-- Charcoal Grill + Skewers + Rising Smoke -->
      <rect x="145" y="152" width="98" height="26" rx="4" fill="#334155" stroke="#1F1B18" stroke-width="2.5"/>
      <rect x="152" y="157" width="84" height="9" rx="2" fill="#F97316"/>
      <line x1="160" y1="154" x2="168" y2="165" stroke="#FDE68A" stroke-width="2.2"/>
      <line x1="184" y1="154" x2="192" y2="165" stroke="#FDE68A" stroke-width="2.2"/>
      <line x1="208" y1="154" x2="216" y2="165" stroke="#FDE68A" stroke-width="2.2"/>
      <path class="smoke-rise" d="M168 148 Q162 134 170 122" stroke="#E2E8F0" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.75"/>
      <path class="smoke-rise-delay" d="M196 148 Q204 132 194 118" stroke="#E2E8F0" stroke-width="4.5" fill="none" stroke-linecap="round" opacity="0.7"/>
      <path class="smoke-rise" d="M220 148 Q216 136 224 124" stroke="#E2E8F0" stroke-width="3.5" fill="none" stroke-linecap="round" opacity="0.65"/>
    `
    : `
      <!-- Milk Tea Sealer Machine + Branded Cup + Steam -->
      <rect x="20" y="132" width="44" height="46" rx="6" fill="#E2E8F0" stroke="#1F1B18" stroke-width="2.5"/>
      <rect x="27" y="140" width="30" height="14" rx="3" fill="#0F172A"/>
      <circle cx="34" cy="147" r="2.8" fill="#22C55E"/>
      <circle cx="44" cy="147" r="2.8" fill="#F59E0B"/>
      <rect x="28" y="160" width="28" height="14" rx="2" fill="#94A3B8" stroke="#1F1B18" stroke-width="1.8"/>
      <!-- Signature Boba Cup on Counter -->
      <path d="M162 148 L184 148 L180 178 L166 178 Z" fill="#FDE68A" stroke="#1F1B18" stroke-width="2.4"/>
      <rect x="160" y="144" width="26" height="6" rx="3" fill="#FFF" stroke="#1F1B18" stroke-width="2"/>
      <line x1="175" y1="132" x2="173" y2="146" stroke="${stripeA}" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="170" cy="172" r="2.4" fill="#1F1B18"/><circle cx="176" cy="173" r="2.4" fill="#1F1B18"/><circle cx="173" cy="167" r="2.4" fill="#1F1B18"/>
      <path class="smoke-rise" d="M196 158 Q202 144 195 132" stroke="#FFF" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.7"/>
      <!-- Small QR Stand -->
      <rect x="206" y="152" width="24" height="26" rx="3" fill="#FFFDF8" stroke="#1F1B18" stroke-width="2.2"/>
      <rect x="211" y="157" width="14" height="12" fill="#1F1B18" opacity="0.85"/>
      <text x="218" y="176" text-anchor="middle" font-size="6.5" font-weight="900" fill="#1F1B18">点单</text>
    `;

  const sponsorAccent = sp.enabled
    ? sp.accentColor || pack.palette.accent
    : pack.palette.ink;

  const logoInMarquee =
    sp.enabled && sp.logoDataUrl
      ? `<clipPath id="marquee-logo-clip"><rect x="16" y="10" width="24" height="24" rx="5"/></clipPath>
         <rect x="15" y="9" width="26" height="26" rx="5" fill="#FFF"/>
         <image href="${sp.logoDataUrl}" x="16" y="10" width="24" height="24" preserveAspectRatio="xMidYMid slice" clip-path="url(#marquee-logo-clip)"/>`
      : '';

  return `
    <svg class="scene-svg" viewBox="0 0 400 214" preserveAspectRatio="xMidYMid meet" aria-label="门店实景">
      <rect x="0" y="0" width="400" height="214" fill="${skyFill}"/>
      <rect x="14" y="62" width="372" height="118" rx="8" fill="${isNight ? '#261D3A' : '#FFF8EB'}" opacity="${isNight ? '0.68' : '0.58'}" stroke="#1F1B18" stroke-width="2.2"/>
      ${weatherFx}
      ${queueSilhouettes}

      <!-- Top Neon / Storefront Signboard -->
      <rect x="0" y="0" width="400" height="44" fill="${sponsorAccent}" stroke="#1F1B18" stroke-width="3"/>
      <rect x="10" y="7" width="380" height="30" rx="6" fill="#1F1B18" stroke="${pack.palette.accent}" stroke-width="2"/>
      ${logoInMarquee}
      <text x="${sp.enabled && sp.logoDataUrl ? 212 : 200}" y="27" text-anchor="middle" font-size="14" font-weight="900" letter-spacing="1.2" fill="${sp.enabled ? '#FDE047' : '#FFF8EB'}">
        ${escapeXml(awningText.slice(0, 20))}
      </text>

      <!-- Striped Awning -->
      ${awningStripes}

      <!-- Owner Behind Counter -->
      ${renderBossOwner(state, isBbq)}

      <!-- Counter Props -->
      ${counterProps}

      <!-- Front Wooden Counter -->
      <rect x="0" y="178" width="400" height="36" fill="${pack.palette.counterWood}" stroke="#1F1B18" stroke-width="3"/>
      <line x1="0" y1="190" x2="400" y2="190" stroke="#1F1B18" stroke-width="2" opacity="0.35"/>
      <rect x="12" y="183" width="132" height="22" rx="4" fill="#FFFDF8" stroke="#1F1B18" stroke-width="2"/>
      <text x="78" y="198" text-anchor="middle" font-size="11" font-weight="900" fill="#1F1B18">${escapeXml(state.shopName.slice(0, 10))}</text>

      <!-- Incoming NPC in Foreground -->
      ${renderNpcCharacter(event)}

      <!-- Reactive Alert Badges & Particles -->
      ${fliesFx}
      ${lowCashBadge}
      ${reactionFx}
    </svg>
  `;
}

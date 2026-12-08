/* ミミの着せ替えアイテム（ミミの SVG の座標：横200・縦214）。線を使わない、ミミと同じフラットな描き方。
   slot：head（頭の上。カチューシャ・ぼうし・ヘッドホン）・face（目のまわり。顔といっしょに動く）・neck（首もと）
         hand（右手に持つ。手の座標：腕の付け根が 0,0、手は 0,35 あたり）・tie（ネクタイの色）・fur（毛の色）
   tab：着せ替えの画面のタブ。unlock：手に入れる条件
         level（レベル）・streak（最高の連続日数）・perfect（実戦20問で満点）・words（定着した単語の数）・season（その月だけ）
   ディズニーなど、ほかの作品のデザインはまねしない（耳とリボンのカチューシャも、オリジナルの形と色にする） */
(() => {
  'use strict';
  const star = (cx, cy, r, inner = .5) => {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * inner : r;
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }
    return d + 'Z';
  };
  const sakura = (cx, cy, r, rot, petal, mid) => {
    let s = `<g transform="rotate(${rot} ${cx} ${cy})">`;
    for (let i = 0; i < 5; i++) s += `<ellipse cx="${cx}" cy="${cy - r * .55}" rx="${r * .45}" ry="${r * .56}" transform="rotate(${i * 72} ${cx} ${cy})" fill="${petal}"/>`;
    return s + `<circle cx="${cx}" cy="${cy}" r="${r * .26}" fill="${mid}"/></g>`;
  };
  // カチューシャ：太くてやわらかい形で、飾りと同じ色（2026-12 に描き直し。細い線が頭の上に浮いて見え、似合わなかった）。
  // 頭のふちより内側にのせて上に毛を見せ、両はしは耳の手前まで。飾りは頭の角に左右1つずつ（右は左の鏡うつし）
  const band = c => `<path d="M40 64 C45 45 67 35.5 100 35.5 C133 35.5 155 45 160 64" fill="none" stroke="${c}" stroke-width="11" stroke-linecap="round"/>`;
  const pair = (draw, x = 62, y = 40, rot = 18) => `<g transform="translate(${x} ${y}) rotate(${-rot})">${draw}</g><g transform="translate(${200 - x} ${y}) rotate(${rot}) scale(-1 1)">${draw}</g>`;
  const catEar = (c, inner) => `<path d="M-14 4 L-4 -24 L15 2 Z" fill="${c}" stroke="${c}" stroke-width="9" stroke-linejoin="round"/><path d="M-6 -1 L-2.5 -13 L5.5 -2 Z" fill="${inner}" stroke="${inner}" stroke-width="5" stroke-linejoin="round"/>`;
  const bunnyEar = (c, inner) => `<ellipse cx="0" cy="-20" rx="12.5" ry="23" fill="${c}"/><ellipse cx="0" cy="-18" rx="6" ry="14.5" fill="${inner}"/>`;
  const starEar = (c, inner) => `<path d="${star(0, -14, 16, .52)}" fill="${c}" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><path d="${star(0, -13, 7.5, .52)}" fill="${inner}" stroke="${inner}" stroke-width="2.4" stroke-linejoin="round"/>`;
  const bow = (c, k) => `<path d="M0 0 C-6 -14 -27 -18 -29 -5 C-31 8 -12 11 0 0 Z M0 0 C6 -14 27 -18 29 -5 C31 8 12 11 0 0 Z" fill="${c}"/><path d="M-11 -4 C-16 -8 -22 -8 -22 -3 C-22 1 -16 2 -11 -1 Z M11 -4 C16 -8 22 -8 22 -3 C22 1 16 2 11 -1 Z" fill="${k}" opacity=".45"/><ellipse cx="0" cy="0" rx="7" ry="8" fill="${k}"/>`;
  // 手に持つ物：腕は外へ35度ひらいているので、持ち物は35度もどして、まっすぐ見えるようにする
  const held = (inner, y = 35, s = 1.5) => `<g transform="translate(0 ${y}) rotate(35) scale(${s})">${inner}</g>`;
  const SUMI = '#3a3633', CREAM = '#fffaf2';
  const FONT = "'Hiragino Sans','Noto Sans JP','Yu Gothic UI',sans-serif";

  const items = [
    // ── カチューシャ ──
    { id: 'cat-ears', tab: 'band', slot: 'head', name: 'ネコ耳カチューシャ', unlock: { level: 4 },
      svg: band('#8f8782') + pair(catEar('#8f8782', '#f0cfc8')) },
    { id: 'ribbon', tab: 'band', slot: 'head', name: 'リボンのカチューシャ', unlock: { level: 8 },
      svg: `${band('#e3948b')}<g transform="translate(100 30) scale(1.2)">${bow('#e3948b', '#c97268')}</g>` },
    { id: 'bunny-ears', tab: 'band', slot: 'head', name: 'うさ耳カチューシャ', unlock: { level: 12 },
      svg: band('#eab4b0') + pair(bunnyEar('#eab4b0', '#f8dcd8'), 74, 38, 10) },
    { id: 'star-band', tab: 'band', slot: 'head', name: '星のカチューシャ', unlock: { level: 16 },
      svg: band('#efc35e') + pair(starEar('#efc35e', '#fbe4a6'), 64, 38, 14) },
    { id: 'crown-band', tab: 'band', slot: 'head', name: '王冠のカチューシャ', unlock: { streak: 30 },
      svg: `${band('#e2b14f')}<g transform="translate(100 33)"><path d="M-22 4 L-24 -20 L-11 -9 L0 -27 L11 -9 L24 -20 L22 4 Z" fill="#e2b14f" stroke="#e2b14f" stroke-width="6" stroke-linejoin="round"/><circle cx="0" cy="-8" r="4.6" fill="#c9604f"/><circle cx="-13" cy="-5" r="3" fill="#fbe6b4"/><circle cx="13" cy="-5" r="3" fill="#fbe6b4"/></g>` },
    { id: 'sakura-band', tab: 'band', slot: 'head', name: '桜のカチューシャ', unlock: { level: 30 },
      svg: band('#eeb3c0') + pair(sakura(0, -10, 21, 10, '#f6c8d3', '#e0849b'), 64, 39, 10) },
    // ── ぼうし ──
    { id: 'beret', tab: 'hat', slot: 'head', name: 'ベレー帽', unlock: { level: 5 },
      svg: `<path d="M48 44 C52 18 104 6 146 20 C162 26 160 42 147 45 C120 49 76 50 53 48 C47 47 46 46 48 44 Z" fill="#3a3633"/><path d="M106 11 L110 3" stroke="#3a3633" stroke-width="4" stroke-linecap="round"/>` },
    { id: 'headphones', tab: 'hat', slot: 'head', name: 'ヘッドホン', unlock: { level: 10 },
      svg: `<path d="M34 72 C34 22 166 22 166 72" fill="none" stroke="${SUMI}" stroke-width="7" stroke-linecap="round"/><rect x="21" y="56" width="20" height="32" rx="10" fill="${SUMI}"/><rect x="159" y="56" width="20" height="32" rx="10" fill="${SUMI}"/><rect x="33" y="62" width="6" height="20" rx="3" fill="#f2b43c"/><rect x="161" y="62" width="6" height="20" rx="3" fill="#f2b43c"/>` },
    { id: 'cap', tab: 'hat', slot: 'head', name: 'キャップ', unlock: { level: 13 },
      svg: `<path d="M50 50 C52 16 148 16 150 50 Z" fill="#f2b43c"/><path d="M100 20 V50" stroke="#e0a332" stroke-width="2"/><ellipse cx="100" cy="51" rx="60" ry="7" fill="#d9982a"/><circle cx="100" cy="19" r="3.6" fill="#d9982a"/>` },
    { id: 'hachimaki', tab: 'hat', slot: 'head', name: '必勝ハチマキ', unlock: { level: 20 },
      svg: `<path d="M33 50 C60 43 140 43 167 50 L167 61 C140 55 60 55 33 61 Z" fill="${CREAM}"/><path d="M165 53 L185 43 L182 53 L187 63 Z" fill="${CREAM}"/>
            <text x="100" y="57.6" text-anchor="middle" font-size="9.5" font-weight="800" fill="#c24c37" font-family="${FONT}">必勝</text>` },
    { id: 'knit-hat', tab: 'hat', slot: 'head', name: 'ニット帽', unlock: { level: 24 },
      svg: `<path d="M47 50 C49 12 151 12 153 50 Z" fill="#c8574a"/><path d="M70 24 V48 M86 18 V48 M100 16 V48 M114 18 V48 M130 24 V48" stroke="#b44c40" stroke-width="2.4" stroke-linecap="round"/><rect x="42" y="42" width="116" height="14" rx="7" fill="#a8463b"/><circle cx="100" cy="10" r="10" fill="${CREAM}"/>` },
    { id: 'santa-hat', tab: 'hat', slot: 'head', name: 'サンタ帽', unlock: { season: 12 },
      svg: `<path d="M50 50 C56 14 108 0 150 30 C160 37 164 46 166 58 L152 50 C130 44 80 44 50 50 Z" fill="#c8413a"/><rect x="44" y="42" width="114" height="13" rx="6.5" fill="${CREAM}"/><circle cx="168" cy="60" r="8.5" fill="${CREAM}"/>` },
    { id: 'mortarboard', tab: 'hat', slot: 'head', name: '博士帽', unlock: { words: 300 },
      svg: `<path d="M64 40 C64 30 136 30 136 40 V48 H64 Z" fill="#2b2230"/><path d="M100 14 L156 30 L100 46 L44 30 Z" fill="#2b2230"/><path d="M100 30 L140 38 V60" fill="none" stroke="#f2b43c" stroke-width="2.4" stroke-linecap="round"/><circle cx="140" cy="62" r="3.4" fill="#f2b43c"/>` },
    // ── メガネ ──
    { id: 'round-glasses', tab: 'face', slot: 'face', name: 'まるメガネ', unlock: { level: 3 },
      svg: `<g fill="rgba(255,255,255,.18)" stroke="${SUMI}" stroke-width="2.8"><circle cx="76.6" cy="74.2" r="11.5"/><circle cx="123.4" cy="74.2" r="11.5"/></g><path d="M88.1 72 Q100 66.5 111.9 72 M65.1 72 L45 67 M134.9 72 L155 67" fill="none" stroke="${SUMI}" stroke-width="2.8" stroke-linecap="round"/>` },
    { id: 'square-glasses', tab: 'face', slot: 'face', name: '黒ぶちメガネ', unlock: { level: 17 },
      svg: `<g fill="rgba(255,255,255,.18)" stroke="#2b2230" stroke-width="3.6"><rect x="62.6" y="64.2" width="28" height="20" rx="5"/><rect x="109.4" y="64.2" width="28" height="20" rx="5"/></g><path d="M90.6 71 H109.4 M62.6 70 L45 66 M137.4 70 L155 66" fill="none" stroke="#2b2230" stroke-width="3.6" stroke-linecap="round"/>` },
    { id: 'sunglasses', tab: 'face', slot: 'face', name: 'サングラス', unlock: { level: 25 },
      svg: `<path d="M62 66 H92 Q92 86 77 86 Q62 86 62 66 Z M108 66 H138 Q138 86 123 86 Q108 86 108 66 Z" fill="#2b2230"/><path d="M92 68 H108 M62 67 L45 63 M138 67 L155 63" stroke="#2b2230" stroke-width="3.4" stroke-linecap="round"/><path d="M68 70 L74 70 M114 70 L120 70" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity=".5"/>` },
    // ── 首もと（ネクタイの色と、首にかける物） ──
    { id: 'tie-navy', tab: 'neck', slot: 'tie', name: 'ネクタイ（テーマの色）', unlock: {}, color: '' }, // id は前の版の保存データのため紺のまま
    { id: 'tie-wine', tab: 'neck', slot: 'tie', name: 'ネクタイ（えんじ）', unlock: { level: 2 }, color: '#8e2f3b' },
    { id: 'tie-green', tab: 'neck', slot: 'tie', name: 'ネクタイ（深緑）', unlock: { level: 6 }, color: '#2f6b4f' },
    { id: 'tie-mustard', tab: 'neck', slot: 'tie', name: 'ネクタイ（からし色）', unlock: { level: 14 }, color: '#d4a017' },
    { id: 'tie-gold', tab: 'neck', slot: 'tie', name: '金のネクタイ', unlock: { streak: 100 }, color: '#e8b730' },
    { id: 'bow-tie', tab: 'neck', slot: 'neck', name: '蝶ネクタイ', unlock: { level: 9 }, hideTie: true,
      svg: `<path d="M100 131 L82 122 Q78 131 82 140 Z M100 131 L118 122 Q122 131 118 140 Z" fill="#c24c37"/><rect x="95.5" y="126.5" width="9" height="9" rx="3" fill="#9e3a2b"/>` },
    { id: 'id-card', tab: 'neck', slot: 'neck', name: '社員証', unlock: { level: 15 },
      svg: `<path d="M70 122 L92 162 M130 122 L108 162" stroke="${SUMI}" stroke-width="3" stroke-linecap="round"/><rect x="86" y="158" width="28" height="34" rx="4" fill="${CREAM}"/><rect x="86" y="158" width="28" height="8" rx="4" fill="${SUMI}"/><rect x="90.5" y="170" width="9" height="11" rx="2" fill="#c9b49c"/><path d="M103 172 H110 M103 177 H109 M90 186 H110" stroke="#a59d92" stroke-width="2" stroke-linecap="round"/>` },
    { id: 'scarf', tab: 'neck', slot: 'neck', name: 'マフラー', unlock: { level: 22 }, hideTie: true,
      svg: `<path d="M50 116 C80 132 120 132 150 116 L152 130 C122 146 78 146 48 130 Z" fill="#c8574a"/><rect x="110" y="128" width="17" height="38" rx="4" fill="#a8463b"/><path d="M113 166 V172 M118.5 166 V172 M124 166 V172" stroke="#a8463b" stroke-width="2.4" stroke-linecap="round"/>` },
    // ── 持ち物（右手） ──
    { id: 'pencil', tab: 'hand', slot: 'hand', name: 'えんぴつ', unlock: { level: 7 },
      svg: held(`<g transform="rotate(-28)"><rect x="-3.6" y="-18" width="7.2" height="28" rx="1.6" fill="#f2b43c"/><rect x="-3.6" y="-22" width="7.2" height="5" rx="1.8" fill="#ee9aa5"/><path d="M-3.6 10 L3.6 10 L0 18 Z" fill="#f3d9b0"/><path d="M-1.2 15.4 L1.2 15.4 L0 18 Z" fill="#2b2230"/></g>`) },
    { id: 'word-cards', tab: 'hand', slot: 'hand', name: '単語帳', unlock: { level: 18 },
      svg: held(`<g transform="rotate(-10)"><rect x="-14" y="-4" width="28" height="17" rx="2.4" fill="${CREAM}"/><rect x="-14" y="-8" width="28" height="17" rx="2.4" fill="#f7d98f"/><circle cx="-9.5" cy="-4.5" r="3.4" fill="none" stroke="#8f95ab" stroke-width="1.8"/><path d="M-3 0 H9" stroke="#b08a2e" stroke-width="2" stroke-linecap="round"/></g>`, 36, 1.4) },
    { id: 'coffee', tab: 'hand', slot: 'hand', name: 'コーヒー', unlock: { level: 27 },
      svg: held(`<path d="M-9 -10 H9 L7 12 H-7 Z" fill="${CREAM}"/><rect x="-9.2" y="-2" width="18.4" height="8" fill="#9a6b45"/><rect x="-10.5" y="-14" width="21" height="5" rx="2.4" fill="${SUMI}"/>`, 37) },
    { id: 'omamori', tab: 'hand', slot: 'hand', name: '合格お守り', unlock: { perfect: true },
      svg: held(`<path d="M-4 -12 Q0 -18 4 -12" fill="none" stroke="#f2b43c" stroke-width="1.8"/><rect x="-9" y="-11" width="18" height="25" rx="3" fill="#c24c37"/><rect x="-6" y="-8" width="12" height="18" rx="1.6" fill="#e9b949"/>
                 <text x="0" y="-0.6" text-anchor="middle" font-size="5.6" font-weight="800" fill="#7a2a20" font-family="${FONT}">合</text><text x="0" y="6.8" text-anchor="middle" font-size="5.6" font-weight="800" fill="#7a2a20" font-family="${FONT}">格</text>`, 38) },
    // ── 毛の色 ──
    { id: 'fur-milk', tab: 'fur', slot: 'fur', name: 'ミルクティー', unlock: {}, fur: null },
    { id: 'fur-choco', tab: 'fur', slot: 'fur', name: 'こげ茶', unlock: { level: 11 }, fur: ['#8c6b52', '#765843'] },
    { id: 'fur-gray', tab: 'fur', slot: 'fur', name: 'グレー', unlock: { level: 19 }, fur: ['#a19c97', '#87827d'] },
    { id: 'fur-white', tab: 'fur', slot: 'fur', name: 'しろ', unlock: { streak: 60 }, fur: ['#ece3d6', '#d6cab9'] },
  ];
  const tabs = [
    { id: 'band', name: 'カチューシャ' }, { id: 'hat', name: 'ぼうし' }, { id: 'face', name: 'メガネ' },
    { id: 'neck', name: '首もと' }, { id: 'hand', name: '持ち物' }, { id: 'fur', name: '毛の色' },
  ];
  window.TOEIC_CLOSET = { items, tabs };
})();

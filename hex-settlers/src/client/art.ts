// The game's own artwork, drawn in code: terrain scenes, resource and card pictures, icons.
// theme.ts decides which drawing (or image file) each id uses.

// ---- parts the drawings share ----
const pine = (x: number, y: number, s = 1, c = '#1f5236', d = '#174029') =>
  `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-2" y="8" width="4" height="7" fill="#4a3322"/><path d="M0-20 9-6H5L12 4H7L14 11H-14L-7 4H-12L-5-6H-9Z" fill="${c}"/><path d="M0-20 9-6H5L12 4H7L14 11H0Z" fill="${d}"/></g>`;
const sheep = (x: number, y: number, f = 1) =>
  `<g transform="translate(${x} ${y}) scale(${f} 1)"><path d="M-5 5v5M4 5v5" stroke="#2e2a26" stroke-width="2"/><path d="M-9 1a5 5 0 0 1 3-7 6 6 0 0 1 10 0 5 5 0 0 1 3 8 5 5 0 0 1-6 4h-5a5 5 0 0 1-5-5Z" fill="#fbf6e9"/><path d="M-8 3a5 5 0 0 0 4 3h5a5 5 0 0 0 6-3" fill="none" stroke="#d9d0bb" stroke-width="2"/><ellipse cx="10" cy="-3" rx="3.6" ry="4.4" fill="#2e2a26"/></g>`;
const bricks = (x: number, y: number) => {
  let o = '';
  [
    [0, 0],
    [13, 0],
    [26, 0],
    [6.5, -7],
    [19.5, -7],
    [13, -14],
  ].forEach(
    ([a, b]) => (o += `<rect x="${x + a}" y="${y + b}" width="12" height="6.2" rx="1" fill="#e08a62"/><path d="M${x + a} ${y + b + 5.2}h12" stroke="#8f3f26" stroke-width="2"/>`),
  );
  return o;
};
const sheaf = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-6 10Q-2 2-9-9M-2 10Q0 0-3-13M2 10Q1 0 4-13M6 10Q2 2 10-9" stroke="#8d5f10" stroke-width="2.4" fill="none"/><path d="M-9-9l-2-6M-3-13l-1-6M4-13l1-6M10-9l3-6" stroke="#fbe08a" stroke-width="4.6" stroke-linecap="round"/><path d="M-5 3h10" stroke="#a2402a" stroke-width="3"/></g>`;
const peak = (x: number, y: number, w: number, h: number) =>
  `<path d="M${x - w} ${y}L${x - w * 0.25} ${y - h * 0.75} ${x} ${y - h} ${x + w * 0.35} ${y - h * 0.6} ${x + w} ${y}Z" fill="#a9b6ca"/><path d="M${x} ${y - h}L${x + w * 0.35} ${y - h * 0.6} ${x + w} ${y}H${x + w * 0.12}L${x - w * 0.1} ${y - h * 0.45}Z" fill="#5a677e"/><path d="M${x - w * 0.25} ${y - h * 0.75}L${x} ${y - h} ${x + w * 0.35} ${y - h * 0.6} ${x + w * 0.12} ${y - h * 0.66} ${x - w * 0.02} ${y - h * 0.52} ${x - w * 0.12} ${y - h * 0.7}Z" fill="#f6f8fb"/>`;
const cactus = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#4d7a4a" stroke-linecap="round" stroke-width="6"><path d="M0 12V-12M0 2H-9V-5M0-2H9V-9"/><path d="M-1.5 10V-11" stroke="#77a56a" stroke-width="1.6"/></g>`;
const bush = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})"><circle cx="-6" cy="0" r="7" fill="#3c7040"/><circle cx="6" cy="0" r="7" fill="#2f5c36"/><circle cy="-5" r="8" fill="#4a854b"/><path d="M-7 0q-1 5 1 7M3-6q-1 5 1 7M8 1q-1 5 1 7" stroke="#ff4b2e" stroke-width="3.4" stroke-linecap="round" fill="none"/></g>`;
const brick = (x: number, y: number) =>
  `<g stroke="#5e2414" stroke-width="1.6" stroke-linejoin="round"><path d="M${x} ${y}h23v12h-23Z" fill="#c4583a"/><path d="M${x} ${y}l6-6h23l-6 6Z" fill="#f0a079"/><path d="M${x + 23} ${y}l6-6v12l-6 6Z" fill="#8f3a24"/></g>`;
const ear = (x: number, y: number, a: number, s = 1) => {
  let o = '';
  for (let k = 0; k < 4; k++)
    o += `<ellipse cx="-3.7" cy="${-k * 5.4}" rx="2.9" ry="4.6" transform="rotate(-26 -3.7 ${-k * 5.4})"/><ellipse cx="3.7" cy="${-k * 5.4}" rx="2.9" ry="4.6" transform="rotate(26 3.7 ${-k * 5.4})"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})" fill="#ffd04a" stroke="#8a5408" stroke-width="1.3">${o}<ellipse cy="-22" rx="3" ry="5"/></g>`;
};
const stone = (d: string, l: string, s: string) =>
  `<path d="${d}" fill="#7785a0"/><path d="${s}" fill="#525f78"/><path d="${l}" fill="#aebad0"/><path d="${d}" fill="none" stroke="#28314a" stroke-width="2.2" stroke-linejoin="round"/>`;
const puff = (c: number[][], g: number, f: string) => c.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + g}" fill="${f}"/>`).join('');
const WOOL = [
  [0, 5, 17],
  [-15, 3, 10],
  [15, 3, 10],
  [-10, -9, 10],
  [10, -9, 10],
  [0, -13, 10],
  [-11, 14, 9],
  [11, 14, 9],
];

// ---- terrain: g = ground, lip = the tile's lower edge, s = scene (the number disc covers 0,14) ----
const SCENES: Record<string, { g: string; lip: string; s: string }> = {
  woodland: {
    g: '#3f8050',
    lip: '#24553a',
    s:
      `<path d="M-60-10Q-20-34 10-18T60-20V60H-60Z" fill="#357146"/><path d="M-60 22Q-10 4 60 26V60H-60Z" fill="#2c6340"/>` +
      pine(-34, -16, 0.8, '#2f6b45', '#24553a') +
      pine(33, -18, 0.8, '#2f6b45', '#24553a') +
      pine(-13, -28, 0.95) +
      pine(14, -30, 1.05) +
      pine(-37, 14, 1) +
      pine(38, 16, 0.95) +
      pine(-22, 42, 0.85) +
      pine(20, 44, 0.8),
  },
  claypit: {
    g: '#cc7450',
    lip: '#8a3d26',
    s:
      `<path d="M-60-6Q-30-26 0-20T60-14V60H-60Z" fill="#b9603d"/><path d="M-60 12Q-34-6 0-2T60 6V60H-60Z" fill="#a65133"/><path d="M-60 34Q-20 20 14 28T60 28V60H-60Z" fill="#934329"/><path d="M-52-12Q-30-24-6-21M-50 8Q-34-3-24-3M26 1Q42 3 52 7M-34 27Q-20 23-6 25" stroke="#eba27e" stroke-width="2" fill="none" stroke-linecap="round"/>` +
      bricks(-19, -21) +
      `<ellipse cx="0" cy="42" rx="12" ry="3.6" fill="#7fb7c2"/><ellipse cx="-3" cy="41" rx="5" ry="1" fill="#d5eef0"/>`,
  },
  meadow: {
    g: '#a3cf6b',
    lip: '#5f8f3b',
    s:
      `<path d="M-60-14Q-30-36 0-20T60-24V60H-60Z" fill="#92c15b"/><path d="M-60 16Q-20-2 20 12T60 8V60H-60Z" fill="#83b34d"/><path d="M-44-3v-9M-32-7v-9M-20-9v-9M-48-8l32-6" stroke="#7b5a36" stroke-width="2.6" stroke-linecap="round" transform="translate(0 -6)"/>` +
      sheep(12, -27) +
      sheep(-32, 17, -1) +
      sheep(33, 20, -1) +
      `<g fill="#fff6c9"><circle cx="-20" cy="42" r="2"/><circle cx="-8" cy="47" r="2"/><circle cx="37" cy="0" r="2"/><circle cx="-6" cy="-39" r="2"/></g><g fill="#f08aa0"><circle cx="9" cy="44" r="2"/><circle cx="-41" cy="-1" r="2"/><circle cx="29" cy="-9" r="2"/></g>`,
  },
  farmland: {
    g: '#eec355',
    lip: '#a87716',
    s:
      `<path d="M-60-8Q0-26 60-8V60H-60Z" fill="#e0b03c"/><g stroke="#c08d22" stroke-width="3" fill="none"><path d="M-40 60Q-30 10-10-16M-20 60Q-14 18-4-17M20 60Q14 18 4-17M40 60Q30 10 10-16M-58 44Q-40 6-18-14M58 44Q40 6 18-14"/></g>` +
      sheaf(-36, 14) +
      sheaf(37, 16) +
      sheaf(-13, 43, 0.7) +
      sheaf(13, 43, 0.7) +
      `<g><path d="M-7-14L-4-34H4L7-14Z" fill="#f7ecd4"/><path d="M0-34H4L7-14H0Z" fill="#d8c7a3"/><path d="M-6-33L0-42 6-33Z" fill="#8d4a2f"/><g class="sails"><path d="M-1-49h5v14h-5zM1-33h-5v14h5zM2-35h14v5H2zM-2-32h-14v-5h14z" fill="#fffaf0" stroke="#7b5a36" stroke-width="1"/></g></g>`,
  },
  quarry: {
    g: '#93a0b6',
    lip: '#4e5a70',
    s:
      `<path d="M-60 0Q0-16 60 0V60H-60Z" fill="#7f8ca3"/><path d="M-60 34Q0 20 60 32V60H-60Z" fill="#6d7990"/>` +
      peak(-26, 4, 24, 38) +
      peak(27, 4, 22, 34) +
      peak(1, -2, 25, 46) +
      `<path d="M-37 26l4-9 9-1 4 8-3 5h-11zM-8 46l4-7 8-1 5 6-3 5H-5z" fill="#a9b6ca"/><path d="M-24 16l4 8-3 5h-6zM4 38l5 6-3 5H1z" fill="#5a677e"/><path d="M31 14l3.5 5-3.5 5-3.5-5zM37 24l2.5 3.5-2.5 3.5-2.5-3.500zM-31 19l2 3-2 3-2-3z" fill="#ffd267"/>`,
  },
  /** A tile nobody has uncovered yet. */
  hidden: {
    g: '#5d7d8e',
    lip: '#3a5564',
    s:
      `<path d="M-60-20Q-34-40-8-26T60-30V60H-60Z" fill="#6b8c9d"/><path d="M-60 12Q-26-8 6 6T60 0V60H-60Z" fill="#7c9cac"/><path d="M-60 40Q-20 22 16 34T60 28V60H-60Z" fill="#8fadbb"/>` +
      `<g fill="none" stroke="#d3e2e8" stroke-width="2.6" stroke-linecap="round"><path d="M-40-28q9-9 18 0t18 0M8-38q8-8 16 0M-44 26q9-9 18 0M12 40q9-9 18 0t12-3"/></g>` +
      `<text y="3" text-anchor="middle" dominant-baseline="central" font-size="38" font-weight="800" fill="#f3e6cb" stroke="#2f4755" stroke-width="5" stroke-linejoin="round" paint-order="stroke">?</text>`,
  },
  dunes: {
    g: '#e6cf9a',
    lip: '#a88a4e',
    s:
      `<circle cx="24" cy="-32" r="8" fill="#fff3cd"/><path d="M-60-6Q-30-34 4-14 30 0 60-18V60H-60Z" fill="#dbbf83"/><path d="M4-14Q-14 0-60 2V-6Q-30-34 4-14Z" fill="#c9a965"/><path d="M-60 26Q-20 2 20 24 44 34 60 22V60H-60Z" fill="#d0b172"/><path d="M20 24Q-8 34-60 40V26Q-20 2 20 24Z" fill="#bd9b58"/>` +
      cactus(-30, -10, 0.95) +
      cactus(35, 14, 0.8) +
      `<path d="M-14 42q7-4 14 0M2 47q5-3 10 0" stroke="#a88a4e" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  },
  grove: {
    g: '#d99a55',
    lip: '#8d5420',
    s:
      `<path d="M-60-10Q0-28 60-10V60H-60Z" fill="#c98743"/><path d="M-60 20Q0 4 60 20V60H-60Z" fill="#b87434"/>` +
      bush(-30, -14) +
      bush(0, -26) +
      bush(30, -14) +
      bush(-37, 18) +
      bush(37, 18) +
      bush(0, 45),
  },
  random: {
    g: '#8aa1ad',
    lip: '#4d6470',
    s: `<g fill="#b9cad2"><circle cx="-24" cy="-14" r="15"/><circle cx="0" cy="-24" r="19"/><circle cx="24" cy="-12" r="15"/><rect x="-38" y="-14" width="76" height="16" rx="8"/></g><g fill="#a3b7c1"><circle cx="-18" cy="36" r="13"/><circle cx="14" cy="38" r="15"/></g>`,
  },
};

// ---- pictures for cards, in a box from -32 to 32 ----
const ICONS: Record<string, string> = {
  timber:
    `<ellipse cx="1" cy="27" rx="25" ry="3.5" fill="#0003"/>` +
    pine(-14, 8, 1.05, '#2f7148', '#235839') +
    pine(6, 3, 1.5, '#246042', '#184530') +
    `<g stroke="#4a2b14" stroke-width="1.6"><path d="M-22 19H4a5 5 0 0 1 0 10H-22Z" fill="#a86a38"/><ellipse cx="-22" cy="24" rx="3.8" ry="5" fill="#efc894"/></g><ellipse cx="-22" cy="24" rx="1.5" ry="2.2" fill="none" stroke="#a86a38" stroke-width="1.2"/>`,
  clay:
    `<ellipse cx="2" cy="26" rx="28" ry="3.5" fill="#0003"/>` +
    brick(-28, 13) +
    brick(-3, 13) +
    brick(-15, -1) +
    brick(-15, -15).replace('<g ', '<g transform="rotate(-7 0 -10)" '),
  wool:
    `<ellipse cy="29" rx="20" ry="2.8" fill="#0003"/><path d="M-9 20v8M9 20v8" stroke="#3a322c" stroke-width="5" stroke-linecap="round"/>` +
    puff(WOOL, 2, '#6d6250') +
    puff(WOOL, 0, '#fffaf0') +
    `<path d="M-19 9q5 5 9 1M10 16q5 3 8-2M-16-8q3-6 8-5" stroke="#d8cdb6" stroke-width="2.2" fill="none" stroke-linecap="round"/><g fill="#3a322c"><ellipse cx="-13" cy="-1" rx="6" ry="3.2" transform="rotate(22 -13 -1)"/><ellipse cx="13" cy="-1" rx="6" ry="3.2" transform="rotate(-22 13 -1)"/><path d="M-9-3Q0-8 9-3 10 8 5 14 0 18-5 14-10 8-9-3Z"/></g>` +
    puff(
      [
        [-5, -7, 4.5],
        [0, -9, 5.5],
        [5, -7, 4.5],
      ],
      0,
      '#fffaf0',
    ) +
    `<g fill="#fff"><circle cx="-4" cy="3" r="2.5"/><circle cx="4" cy="3" r="2.5"/></g><g fill="#17130e"><circle cx="-3.6" cy="3.4" r="1.3"/><circle cx="3.6" cy="3.4" r="1.3"/></g><ellipse cy="11" rx="3" ry="1.9" fill="#eaa79c"/>`,
  grain:
    `<g transform="translate(0 1) scale(.9)"><g stroke="#8a5408" stroke-width="3.8" stroke-linecap="round" fill="none"><path d="M0 12V-4M-2 12Q-6 4-10-2M2 12Q6 4 10-2M-3 12Q-12 6-19 3M3 12Q12 6 19 3M0 12V28M-2 12-9 28M2 12 9 28"/></g><g stroke="#f3bd3c" stroke-width="2" stroke-linecap="round" fill="none"><path d="M0 12V-4M-2 12Q-6 4-10-2M2 12Q6 4 10-2M-3 12Q-12 6-19 3M3 12Q12 6 19 3M0 12V28M-2 12-9 28M2 12 9 28"/></g>` +
    ear(-19, 3, -38, 0.85) +
    ear(19, 3, 38, 0.85) +
    ear(-10, -2, -17, 0.95) +
    ear(10, -2, 17, 0.95) +
    ear(0, -4, 0, 1.02) +
    `<path d="M-6 9.500Q0 13 6 9.500L6.5 15.500Q0 19-6.5 15.500Z" fill="#c8402f" stroke="#6e1c12" stroke-width="1.4"/></g>`,
  ore:
    `<ellipse cy="27" rx="29" ry="3.5" fill="#0003"/>` +
    stone('M-14 6L-13-12 0-22 13-14 16 4 2 12Z', 'M-13-12L0-22 13-14 1-5Z', 'M1-5L13-14 16 4 2 12Z') +
    stone('M-29 25L-30 9-19 0-5 5-1 25Z', 'M-30 9L-19 0-5 5-15 13Z', 'M-15 13L-5 5-1 25H-13Z') +
    stone('M0 25L-1 9 11 1 26 7 29 25Z', 'M-1 9L11 1 26 7 13 14Z', 'M13 14L26 7 29 25H15Z') +
    `<g fill="#ffb740" stroke="#8a4d05" stroke-width="1.1" stroke-linejoin="round"><path d="M-6-4l4 3-2 5-5-1-1-4ZM-23 15l4 2-1 4-5 0-1-3ZM5 16l5 1 0 4-5 1-2-3Z"/></g><path d="M7-9l3 4M20 14l3 3" stroke="#ffcf73" stroke-width="2" stroke-linecap="round"/>`,
  spice: `<ellipse cy="27" rx="20" ry="3" fill="#0003"/><g stroke="#6d140c" stroke-width="2" stroke-linejoin="round"><path d="M-14-12Q0-20 4-8 8 12-14 25-6 8-14-12Z" fill="#c72c1c"/><path d="M4-13Q20-18 22-3 23 14 6 27 12 8 4-13Z" fill="#ee4a2c"/></g><path d="M11-10q6 1 7 8" stroke="#ffb08f" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M-9-13Q-10-22-3-26M12-14Q11-22 17-27" stroke="#2f6b34" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  bandit: `<path d="M-27 32Q-26 9 0 7 26 9 27 32Z" fill="#332d40" stroke="#15111c" stroke-width="2"/><path d="M-18 8Q-22-25 0-29 22-25 18 8 0 19-18 8Z" fill="#4a4260" stroke="#15111c" stroke-width="2"/><path d="M0-29Q22-25 18 8 12 13 0 13.500Z" fill="#3a334d"/><path d="M-12 3Q-15-17 0-20 15-17 12 3 0 11-12 3Z" fill="#15111c"/><path d="M-13.5-10Q0-14 13.5-10L13-1Q0 3-13-1Z" fill="#e8483a"/><g fill="#fff"><path d="M-10-6Q-6-10-2-5-6-1-10-6ZM10-6Q6-10 2-5 6-1 10-6Z"/></g><circle cx="-5.5" cy="-5.5" r="1.5" fill="#15111c"/><circle cx="5.5" cy="-5.5" r="1.5" fill="#15111c"/><path d="M13-6l9-4-3 6 5 4-11-1Z" fill="#c4342a"/>`,
};

// special cards
const OUT = 'stroke="#2a1c10" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"';
Object.assign(ICONS, {
  pathfinders: `<ellipse cy="28" rx="20" ry="3" fill="#0003"/><g ${OUT}><path d="M-3-26H3V28H-3Z" fill="#8a5a34"/><path d="M-22-20H14L24-13 14-6H-22Z" fill="#f0d39a"/><path d="M22-1H-14L-24 6-14 13H22Z" fill="#e0b873"/></g><path d="M-14-13H8M12 6H-8" stroke="#8a5a34" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="6 4"/><path d="M-13 28q2-7 5-1 1-9 5-1M7 28q2-6 4-1 2-7 5 0" fill="#4f8f4c"/>`,
  harvest: `<ellipse cy="28" rx="25" ry="3" fill="#0003"/>${ear(-10, 2, -14, 0.8)}${ear(4, 0, 8, 0.8)}<g ${OUT}><path d="M8-4l9-9 9 7 0 12H8Z" fill="#8896b0"/><path d="M8-4l9-9 9 7-9 5Z" fill="#b9c5d8"/><circle cx="-18" cy="1" r="7" fill="#d9412f"/><path d="M-27 4H27L21 27Q0 31-21 27Z" fill="#c58a4a"/></g><path d="M-24 11Q0 16 24 11M-22 19Q0 24 22 19M-12 6l3 21M0 7v21M12 6l-3 21" stroke="#7d4e22" stroke-width="1.6" fill="none"/>`,
  requisition: `<ellipse cy="29" rx="20" ry="2.6" fill="#0003"/><g ${OUT}><path d="M-17-22H15V22H-17Z" fill="#fbf0d5"/><path d="M-21-27H19a4 4 0 0 1 0 9H-21a4 4 0 0 1 0-9ZM-21 18H19a4 4 0 0 1 0 9H-21a4 4 0 0 1 0-9Z" fill="#e3c790"/></g><path d="M-11-11H9M-11-4H9M-11 3H0" stroke="#8a6a3c" stroke-width="2.6" stroke-linecap="round"/><path d="M5 13l-3 12 6-4 6 4-3-12Z" fill="#8f1f1a"/><circle cx="8" cy="9" r="7" fill="#d0392c" stroke="#6e1c12" stroke-width="1.8"/><circle cx="8" cy="9" r="3" fill="none" stroke="#ffb3a1" stroke-width="1.6"/>`,
  monument: `<ellipse cy="28" rx="27" ry="3" fill="#0003"/><g ${OUT}><path d="M-26 20H26V27H-26ZM-22 14H22V20H-22Z" fill="#d9d2c0"/><path d="M-18-8H-11V14H-18ZM-3.5-8H3.500V14H-3.500ZM11-8H18V14H11Z" fill="#fbf5e6"/><path d="M-24-8L0-26 24-8Z" fill="#efe7d3"/></g><path d="M0-23l2.3 4.8 5.2.6-3.9 3.6 1.1 5.200L0-11.4-4.7-8.8-3.6-14-7.5-17.6-2.3-18.200Z" fill="#f6b73c" stroke="#8a5408" stroke-width="1"/>`,
  caravan: `<ellipse cy="28" rx="27" ry="3" fill="#0003"/><g ${OUT}><path d="M-24 8Q-27-22-4-22H8Q29-22 25 8Z" fill="#fbf0d5"/><path d="M-9 8Q-12-22-2-22M8 8Q12-22 5-22" fill="none"/><path d="M-27 6H27V15H-27Z" fill="#b97a45"/><circle cx="-14" cy="19" r="9" fill="#8a5a34"/><circle cx="15" cy="19" r="9" fill="#8a5a34"/><circle cx="-14" cy="19" r="2.5" fill="#f0d39a"/><circle cx="15" cy="19" r="2.5" fill="#f0d39a"/></g><path d="M-14 12v14M-21 19h14M15 12v14M8 19h14" stroke="#f0d39a" stroke-width="1.6"/>`,
});
// pieces, awards and button icons
Object.assign(ICONS, {
  road: `<g transform="rotate(-32)" ${OUT}><path d="M-29-8H29V8H-29Z" fill="#c58a4a"/><path d="M-17-8V8M-5-8V8M7-8V8M19-8V8" fill="none"/></g>`,
  village: `<g ${OUT}><path d="M-19 25V-3H19V25Z" fill="#f3e2c2"/><path d="M-26 0L0-24 26 0 20 4 0-14-20 4Z" fill="#c4583a"/><path d="M-6 25V9H6V25Z" fill="#8a5a34"/></g>`,
  town: `<g ${OUT}><path d="M-27 26V4H6V26Z" fill="#f3e2c2"/><path d="M4 26V-14H25V26Z" fill="#fbf0d5"/><path d="M-30 6L-11-9 8 6Z" fill="#c4583a"/><path d="M1-12L14.5-28 28-12Z" fill="#c4583a"/><path d="M-15 26V13H-6V26Z" fill="#8a5a34"/><path d="M11-5H18V4H11Z" fill="#5fa0b0"/></g>`,
  dev: `<g transform="rotate(8)" ${OUT}><path d="M-19-27H19V27H-19Z" fill="#7b5fa8"/><path d="M-14-22H14V22H-14Z" fill="#9a80c6"/><path d="M0-13 11-6.500V6.500L0 13-11 6.500V-6.500Z" fill="#f6b73c"/></g>`,
  cards: `<g ${OUT}><path d="M-22-18L3-24 13 17-12 23Z" fill="#c9b48a"/><path d="M-8-22H20V22H-8Z" fill="#f3e6cb"/></g>`,
  trade: `<g ${OUT}><path d="M-27-13H8V-23L27-8 8 7V-3H-27Z" fill="#f6b73c"/><path d="M27 13H-8V3L-27 14-8 29V19H27Z" fill="#8fd0d8"/></g>`,
  bank: `<g ${OUT}><path d="M-27 19H27V27H-27Z" fill="#d9c08c"/><path d="M-21-5H-12V19H-21ZM-4.5-5H4.500V19H-4.500ZM12-5H21V19H12Z" fill="#fbf0d5"/><path d="M-27-6L0-26 27-6Z" fill="#e8d3a3"/><circle cy="-13" r="4" fill="#f6b73c"/></g>`,
  star: `<path d="M0-26l7.6 16.4 17.9 2.1-13.3 12.2 3.6 17.700L0 13.5-15.8 22.4-12.2 4.7-25.5-7.5-7.6-9.600Z" fill="#f6b73c" stroke="#8a5408" stroke-width="2.4" stroke-linejoin="round"/>`,
  longestRoad: `<circle r="28" fill="#f6b73c" stroke="#8a5408" stroke-width="3"/><g transform="rotate(-32) scale(.72)" ${OUT}><path d="M-29-9H29V9H-29Z" fill="#8a5a34"/><path d="M-15-9V9M0-9V9M15-9V9" fill="none" stroke="#f0d39a"/></g>`,
  largestArmy: `<circle r="28" fill="#4a4260" stroke="#15111c" stroke-width="3"/><path d="M-19-8Q0-15 19-8L18 5Q0 12-18 5Z" fill="#e8483a"/><path d="M-14-1Q-8-7-2 0-8 5-14-1ZM14-1Q8-7 2 0 8 5 14-1Z" fill="#fff"/><path d="M18-5l9-4-2 7 4 5-11-1Z" fill="#c4342a"/>`,
  trophy: `<g ${OUT}><path d="M-15-24H15V-6Q15 10 0 10-15 10-15-6Z" fill="#f6b73c"/><path d="M-15-19H-25Q-25-1-12-1M15-19H25Q25-1 12-1" fill="none" stroke="#f6b73c" stroke-width="5"/><path d="M-4 10H4V18H-4ZM-14 18H14V26H-14Z" fill="#d99a24"/></g>`,
  map: `<g ${OUT}><path d="M-27-17L-9-24 9-17 27-24V17L9 24-9 17-27 24Z" fill="#8dbb78"/><path d="M-9-24V17M9-17V24" fill="none"/></g><path d="M0-9l8 4.500v9L0 9-8 4.500v-9Z" fill="#f6b73c" stroke="#2a1c10" stroke-width="1.8"/>`,
  eraser: `<g transform="rotate(-28)" ${OUT}><path d="M-25-11H25V11H-25Z" fill="#f08aa0"/><path d="M-3-11H25V11H-3Z" fill="#5f8fd6"/></g>`,
  logo: `<path d="M0-30 26-15V15L0 30-26 15V-15Z" fill="#f6b73c"/><path d="M-13 13V-3L0-15 13-3V13Z" fill="#17303e"/>`,
  happy: `<circle r="27" fill="#f8cf5f" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-10-9V-4M10-9V-4M-13 6Q0 20 13 6"/></g>`,
  laugh: `<circle r="27" fill="#f8cf5f" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-16-4L-10-10-4-4M4-4L10-10 16-4"/><path d="M-14 3H14Q12 19 0 19-12 19-14 3Z" fill="#7a2418"/><path d="M-9 5H9" stroke="#fffaf0" stroke-width="4"/></g>`,
  wow: `<circle r="27" fill="#f8cf5f" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-15-17Q-10-21-5-17M5-17Q10-21 15-17" stroke-width="3"/><circle cx="-10" cy="-7" r="3.6" fill="#2a1c10" stroke="none"/><circle cx="10" cy="-7" r="3.6" fill="#2a1c10" stroke="none"/><ellipse cy="11" rx="6" ry="8" fill="#7a2418"/></g>`,
  sly: `<circle r="27" fill="#f8cf5f" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-25-12Q0-17 25-12L23 1Q12 5 3-2H-3Q-12 5-23 1Z" fill="#c4342a"/><g stroke="none" fill="#fffaf0"><path d="M-16-6L-5-4Q-10 1-16-6ZM16-6L5-4Q10 1 16-6Z"/></g><path d="M-6 13Q6 17 13 8"/></g>`,
  sad: `<circle r="27" fill="#a9c7e8" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-16-11L-7-14M16-11L7-14" stroke-width="3"/><path d="M-10-5V-1M10-5V-1M-10 15Q0 6 10 15"/><path d="M14 4Q19 11 14 13 9 11 14 4Z" fill="#fffaf0" stroke-width="1.8"/></g>`,
  angry: `<circle r="27" fill="#f08a5c" stroke="#2a1c10" stroke-width="2.4"/><path d="M-20 14A24 24 0 0 0 23 8 27 27 0 0 1-20 14Z" fill="#0002"/><g stroke="#2a1c10" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-17-13L-6-7M17-13L6-7"/><path d="M-9-2V1M9-2V1"/><path d="M-11 9H11V16H-11Z" fill="#fffaf0" stroke-width="2.6"/><path d="M-4 9V16M4 9V16" stroke-width="2"/></g>`,
  hint: `<g ${OUT}><path d="M-9-20Q0-34 9-20" fill="none" stroke-width="3"/><path d="M-13-20H13L16-13H-16Z" fill="#a87b4f"/><path d="M-13-13H13V16H-13Z" fill="#ffe9ae"/><path d="M-16 16H16V24H-16Z" fill="#a87b4f"/></g><path d="M0-8Q9 3 4 10 0 14-4 10-9 3 0-8Z" fill="#f08a1f"/><path d="M0 1Q4 6 0 10-4 6 0 1Z" fill="#fff3cd"/>`,
  soundOn: `<path d="M-24-8H-13L1-20V20L-13 8H-24Z" fill="currentColor"/><path d="M9-9Q16 0 9 9M16-17Q29 0 16 17" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>`,
  soundOff: `<path d="M-24-8H-13L1-20V20L-13 8H-24Z" fill="currentColor"/><path d="M10-8L25 8M25-8L10 8" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>`,
});

const hexAt = (y: number, s: number) =>
  [0, 1, 2, 3, 4, 5]
    .map((i) => {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      return `${(s * Math.cos(a)).toFixed(1)},${(y + s * Math.sin(a)).toFixed(1)}`;
    })
    .join(' ');
const symbol = (id: string, box: string, body: string) => `<symbol id="art-${id}" viewBox="${box}">${body}</symbol>`;

/** Terrain symbols are drawn round 0,0 for a hex of size 60; this is the box they fill. */
export const TILE_BOX = { x: -58, y: -62, w: 116, h: 124 };

/** The ids that have a drawing. */
export const DRAWN = new Set([...Object.keys(SCENES), ...Object.keys(ICONS)]);

/** Every drawing as an SVG <symbol>, put in the page once (see ArtDefs) and shown with <use href="#art-…">. */
export const SYMBOLS = `<clipPath id="art-clip"><polygon points="${hexAt(0, 53)}"/></clipPath>${Object.entries(SCENES)
  .map(([id, { g, lip, s }]) =>
    symbol(
      id,
      Object.values(TILE_BOX).join(' '),
      `<polygon points="${hexAt(3, 54)}" fill="${lip}"/><polygon points="${hexAt(0, 53)}" fill="${g}"/><g clip-path="url(#art-clip)">${s}<polygon points="${hexAt(0, 50)}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"/></g>`,
    ),
  )
  .join('')}${Object.entries(ICONS)
  .map(([id, s]) => symbol(id, '-32 -32 64 64', s))
  .join('')}`;

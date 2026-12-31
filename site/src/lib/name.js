// The name at the top of the home page: the letters and the waves of the logo. "Vibe" ripples and
// "flow" runs straight. A click, or copying the command, brings all of it into line, from the point
// that was touched.
//
// Everything is in the measures of the logo: 1000 is the height of a letter, 0 is the baseline, and
// heights grow upwards. Seven cuts split the letters into eight bands.
const VIBE = 'M387 0L26 -1000L278 -1000L529 -277L575 -410L780 -1000L1032 -1000L669 0ZM1062 0L1062 -758L1304 -758L1304 0ZM1058 -842L1058 -1000L1308 -1000L1308 -842ZM1882 17L1862 16L1843 15L1825 12L1808 9L1791 4L1775 -2L1759 -9L1745 -16L1731 -25L1718 -35L1705 -45L1694 -57L1683 -69L1673 -82L1664 -96L1655 -110L1651 0L1417 0L1417 -1000L1538 -1000L1659 -1000L1659 -649L1667 -663L1676 -675L1686 -688L1697 -699L1708 -710L1720 -721L1733 -730L1747 -740L1762 -748L1777 -755L1793 -761L1809 -766L1826 -770L1844 -772L1863 -774L1882 -775L1905 -774L1928 -772L1950 -768L1971 -762L1991 -756L2010 -747L2029 -737L2047 -726L2064 -713L2080 -699L2095 -683L2109 -667L2122 -649L2134 -630L2145 -609L2155 -588L2164 -565L2172 -541L2179 -517L2184 -491L2188 -464L2191 -437L2193 -408L2194 -379L2193 -349L2191 -321L2188 -293L2184 -267L2179 -241L2172 -217L2164 -193L2155 -170L2145 -149L2134 -128L2122 -109L2109 -91L2095 -74L2080 -59L2064 -45L2047 -32L2029 -21L2010 -11L1991 -2L1971 5L1950 10L1928 14L1905 16ZM1806 -162L1821 -163L1835 -166L1849 -171L1862 -178L1874 -186L1885 -197L1896 -209L1906 -223L1915 -240L1923 -257L1930 -276L1935 -297L1939 -320L1942 -344L1944 -369L1945 -396L1944 -424L1942 -449L1940 -473L1935 -496L1930 -517L1924 -536L1916 -553L1907 -569L1898 -584L1887 -596L1876 -607L1863 -615L1850 -622L1837 -627L1822 -630L1806 -631L1795 -630L1784 -629L1773 -627L1763 -624L1753 -620L1744 -615L1735 -610L1726 -603L1718 -596L1711 -588L1704 -579L1697 -570L1691 -559L1685 -548L1676 -524L1668 -496L1666 -481L1663 -466L1660 -432L1659 -415L1659 -378L1661 -344L1663 -328L1668 -298L1676 -271L1680 -258L1691 -235L1697 -224L1704 -215L1711 -206L1718 -198L1726 -190L1735 -184L1744 -178L1753 -173L1763 -169L1773 -166L1784 -164L1795 -163ZM2628 17L2599 16L2571 14L2543 10L2517 5L2491 -2L2467 -11L2443 -21L2421 -32L2399 -45L2379 -59L2360 -75L2342 -91L2325 -109L2310 -128L2296 -149L2283 -170L2272 -193L2262 -217L2253 -241L2247 -267L2241 -294L2237 -321L2235 -349L2234 -379L2235 -408L2237 -437L2241 -464L2247 -491L2253 -516L2262 -541L2272 -564L2283 -587L2296 -608L2310 -629L2325 -648L2342 -666L2360 -682L2379 -698L2399 -712L2420 -725L2443 -737L2466 -747L2491 -755L2516 -762L2543 -768L2570 -772L2598 -774L2627 -775L2656 -774L2684 -772L2711 -768L2737 -762L2762 -755L2786 -746L2809 -736L2831 -724L2852 -711L2872 -697L2891 -681L2908 -663L2924 -645L2939 -625L2952 -604L2964 -581L2975 -557L2985 -532L2993 -507L2999 -480L3004 -451L3008 -422L3010 -392L3011 -338L3011 -370L2869 -370L2485 -370L2486 -296L2489 -278L2492 -262L2497 -246L2503 -232L2511 -219L2519 -208L2528 -197L2539 -188L2550 -181L2562 -174L2575 -169L2588 -164L2602 -161L2617 -159L2633 -159L2645 -159L2666 -162L2686 -166L2696 -170L2713 -178L2721 -183L2728 -189L2735 -196L2741 -203L2746 -211L2751 -220L2755 -230L2759 -240L3001 -227L2992 -198L2981 -171L2968 -146L2953 -123L2935 -101L2916 -81L2894 -63L2870 -46L2845 -31L2818 -19L2789 -8L2760 1L2729 8L2697 13L2663 16ZM2485 -500L2766 -500L2765 -516L2763 -531L2759 -545L2755 -558L2749 -570L2743 -580L2735 -590L2726 -599L2716 -607L2705 -614L2694 -619L2682 -624L2670 -628L2656 -630L2642 -632L2627 -632L2613 -632L2599 -630L2586 -627L2573 -624L2562 -619L2550 -613L2540 -605L2530 -597L2521 -588L2512 -578L2505 -567L2499 -555L2494 -543L2490 -529L2487 -515Z';
const FLOW = 'M3145 0L3145 -748L3146 -777L3149 -805L3154 -831L3161 -855L3170 -878L3182 -898L3195 -917L3210 -935L3227 -950L3247 -963L3269 -974L3293 -984L3319 -991L3347 -996L3378 -999L3411 -1000L3587 -1000L3587 -846L3587 -886L3564 -886L3460 -886L3441 -883L3433 -881L3425 -877L3419 -873L3413 -868L3407 -862L3403 -855L3399 -846L3396 -837L3393 -825L3390 -799L3388 -738L3388 0ZM3032 -630L3032 -758L3576 -758L3576 -630ZM3694 0L3694 -1000L3936 -1000L3936 0ZM4419 17L4389 16L4361 14L4333 10L4306 5L4281 -2L4256 -11L4232 -21L4210 -32L4188 -45L4167 -59L4148 -75L4130 -91L4113 -109L4098 -128L4084 -149L4071 -170L4059 -193L4049 -217L4040 -241L4034 -267L4028 -294L4024 -321L4022 -349L4021 -379L4022 -408L4024 -437L4028 -464L4034 -491L4040 -516L4049 -541L4059 -564L4071 -587L4084 -609L4098 -629L4113 -648L4130 -666L4148 -682L4167 -698L4188 -712L4210 -725L4232 -737L4256 -747L4281 -755L4306 -762L4333 -768L4361 -772L4389 -774L4419 -775L4448 -774L4477 -772L4504 -768L4531 -762L4556 -755L4581 -747L4605 -737L4627 -725L4649 -712L4670 -698L4689 -682L4707 -666L4723 -648L4739 -629L4753 -609L4766 -587L4778 -564L4788 -541L4796 -516L4803 -491L4809 -464L4813 -437L4815 -408L4816 -379L4815 -349L4813 -321L4809 -294L4803 -267L4796 -241L4788 -217L4778 -193L4766 -170L4753 -149L4739 -128L4723 -109L4707 -91L4689 -75L4670 -59L4649 -45L4627 -32L4605 -21L4581 -11L4556 -2L4531 5L4504 10L4477 14L4448 16ZM4419 -162L4436 -163L4452 -166L4467 -171L4482 -178L4495 -186L4507 -197L4518 -209L4528 -223L4537 -239L4545 -257L4552 -276L4557 -297L4561 -320L4564 -344L4566 -369L4567 -396L4566 -423L4564 -449L4561 -473L4557 -495L4552 -516L4545 -535L4537 -553L4528 -569L4518 -583L4507 -596L4495 -606L4482 -615L4467 -622L4452 -627L4436 -630L4419 -631L4401 -630L4385 -627L4370 -622L4355 -615L4342 -606L4330 -596L4319 -583L4309 -569L4300 -553L4292 -535L4285 -516L4280 -495L4276 -473L4273 -449L4271 -423L4270 -396L4271 -369L4273 -344L4276 -320L4280 -297L4285 -276L4292 -257L4300 -239L4309 -223L4319 -209L4330 -197L4342 -186L4355 -178L4370 -171L4385 -166L4401 -163ZM5029 0L4807 -758L5047 -758L5163 -284L5289 -758L5476 -758L5603 -284L5632 -402L5719 -758L5959 -758L5737 0L5514 0L5383 -440L5252 0Z';
const BANDS = 8;
const CUT = 36;
const STEP = (1000 + CUT) / BANDS;

const ease = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
// Goes to v and never past the limit: a wave calms down before it leaves a splinter of a letter.
const within = (v, up, down) => {
  const limit = v > 0 ? up : down;
  return limit > 0 ? v / (1 + (Math.abs(v) / limit) ** 4) ** 0.25 : 0;
};

// Where cut j passes: [from x, to x, height of the letter there]. The two at the top skip the dot of
// the i and the low letters, where they would only leave splinters.
export const stretches = (j) => (j < 6
  ? [[-100, 1045, 1000], [1045, 1345, 758], [1345, 3310, 1000], [3310, 6100, 1000]]
  : [[-100, 1045, 1000], [1345, j === 6 ? 1663 : 3310, 1000], [3310, 6100, 1000]]);

// The bottom and the top of cut j at x, t seconds after the page opened. `loose` goes from 1, the
// waves, to 0, in line. `pointer` is { x, y, pull }: it pushes the cuts away.
export function cut(j, x, t, loose = 1, height = 1000, pointer) {
  const reach = 3300 + 5200 * (1 - ease(0, 2.6, t)); // the whole name ripples at first, and then only "Vibe"
  const last = height === 1000 ? 7 : 5;
  return [STEP * j - CUT, STEP * j].map((rest) => {
    let v = (1 - ease(100, reach, x)) * 115 * Math.sin((x / 1300) * Math.PI * 2 + 0.3 + (1.88 * rest) / 1000 - t * 1.15);
    if (pointer?.pull > 0.01) {
      const dx = x - pointer.x;
      const dy = rest - pointer.y;
      v += pointer.pull * 120 * Math.exp(-(dx * dx + dy * dy * 1.6) / 210000) * Math.tanh(dy / 160);
    }
    return rest + loose * within(v, height - 50 - STEP * last + (last - j) * 38.5, STEP - CUT - 50 + (j - 1) * 38.5);
  });
}

export function drawName(button) {
  const canvas = button.querySelector('canvas');
  const g = canvas.getContext('2d');
  const letters = { vibe: new Path2D(VIBE), flow: new Path2D(FLOW) };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pointer = { x: 0, y: 0, pull: 0, over: false };
  const start = performance.now();
  let ratio, scale, lines;
  let inLine = false;
  let since = -99;
  let from = [0, 0];

  function measure() {
    ratio = Math.min(2, devicePixelRatio);
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    const stacked = canvas.clientWidth / canvas.clientHeight < 3; // the style sheet decides, by the shape of the canvas
    scale = canvas.clientWidth / (stacked ? 2990 : 5933);
    lines = stacked
      ? [{ paths: [letters.vibe], x: -26, y: 1003, left: -20, right: 3020 }, { paths: [letters.flow], x: -3032, y: 2150, left: 3022, right: 6020 }]
      : [{ paths: [letters.vibe, letters.flow], x: -26, y: 1003, left: -20, right: 6020 }];
  }

  function draw(now) {
    const t = still ? 9 : (now - start) / 1000;
    const front = (now / 1000 - since) * 5200; // how far the change has gone from the point touched
    const { color, accentColor } = getComputedStyle(button);
    pointer.pull += (Number(pointer.over) - pointer.pull) * 0.08;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const { paths, x: left0, y: base, left, right } of lines) {
      g.save();
      g.setTransform(ratio * scale, 0, 0, ratio * scale, left0 * ratio * scale, base * ratio * scale);
      g.beginPath();
      g.rect(left, -1003, right - left, 1030);
      g.clip();
      g.fillStyle = inLine ? color : accentColor;
      for (const path of paths) g.fill(path);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = inLine ? accentColor : color;
      g.beginPath();
      g.arc(from[0], -from[1], Math.min(front, 20000), 0, 7);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      for (let j = 1; j < BANDS; j++) {
        for (const [a, b, height] of stretches(j)) {
          if (b <= left || a >= right) continue;
          const lower = [];
          const upper = [];
          for (let x = a; ; x = Math.min(b, x + 45)) {
            const changed = ease(-900, 900, front - Math.hypot(x - from[0], STEP * j - from[1]));
            const [low, high] = cut(j, x, t, inLine ? 1 - changed : changed, height, pointer);
            lower.unshift([x, -low]);
            upper.push([x, -high]);
            if (x >= b) break;
          }
          g.beginPath();
          for (const point of [...upper, ...lower]) g.lineTo(...point);
          g.fill();
        }
      }
      g.restore();
    }
  }

  // A point of the screen, in the measures of the logo.
  function place({ clientX, clientY }) {
    const box = canvas.getBoundingClientRect();
    const y = (clientY - box.top) / scale;
    const line = lines[lines.length > 1 && y > 1075 ? 1 : 0];
    return [(clientX - box.left) / scale - line.x, line.y - y];
  }

  function change(to, point) {
    inLine = to;
    from = point;
    since = still ? -99 : performance.now() / 1000;
    button.setAttribute('aria-pressed', String(to));
    if (still) draw(0);
  }

  button.addEventListener('click', (event) => change(!inLine, event.detail ? place(event) : [3000, 500]));
  button.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    [pointer.x, pointer.y] = place(event);
    pointer.over = true;
  });
  button.addEventListener('pointerleave', () => { pointer.over = false; });

  measure();
  new ResizeObserver(() => { measure(); draw(performance.now()); }).observe(canvas);
  if (still) {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => draw(0));
  } else {
    let seen = true;
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }).observe(canvas);
    requestAnimationFrame(function next(now) { if (seen) draw(now); requestAnimationFrame(next); });
  }
  return { straighten: () => { if (!inLine) change(true, [4600, -900]); } };
}

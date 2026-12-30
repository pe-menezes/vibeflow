// The rows the bands of the hero end as: each step, and who does it. The share image has the same
// ones (scripts/make-assets.mjs).
export const heroRows = (t) => [
  { text: t.heroBand1, step: t.heroBandYou },
  { text: t.heroBand2, step: 'gen-spec' },
  { text: t.heroBand3, step: t.heroBandYou },
  { text: t.heroBand4, step: 'implement' },
  { text: t.heroBand5, step: 'audit' },
  { text: t.heroBand6, step: 'audit' },
];

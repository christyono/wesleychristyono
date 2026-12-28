export const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const to = (path: string) => `${base}${path}`;

export const links = {
  linkedin: 'https://www.linkedin.com/in/wesley-christyono/',
  github: 'https://github.com/christyono',
  wayway: 'https://waywaycorp.com',
};

export const now = {
  updated: new Date('2026-12-27T12:00:00Z'),
  focus: 'Building Monsaic, so an everyday investor can check the evidence behind a stock before acting on it.',
  question: 'How many products can one founder actually build?',
};

/** Only work that is already public. Availability matches waywaycorp.com. */
export const live = [
  {
    id: 'monsaic',
    name: 'Monsaic',
    url: 'https://monsaic.ai',
    line: 'Source-backed stock research for everyday investors',
    detail:
      'You get a dated report with its sources, bull, base and bear scenarios, and what would prove the idea wrong. It’s for education, not investment advice.',
  },
  {
    id: 'makan',
    name: 'Makan',
    url: 'https://joinmakan.com',
    line: 'Places to eat, from people whose taste you trust',
    detail: 'An average score comes from strangers. Makan starts with people you’d ask in the first place.',
  },
] as const;

export const building = [
  { name: 'Kam', line: 'A contact card that remembers who you met, where, and what you talked about.' },
  { name: 'Allergy card', line: 'Pick what you can’t eat once, then show restaurant staff a card in their language.' },
  { name: 'Preink', line: 'Turns a vague tattoo idea into a clear brief your artist can work from.' },
];

export const open = [
  {
    name: 'autodeploy',
    url: 'https://github.com/christyono/autodeploy',
    line: 'Push to your branch, and the site on your own server updates itself. If the new version fails, the old one comes back.',
  },
];

/* Takeover — static game data: buildings, ideologies, news copy, side colours. */
(function () {
  'use strict';
  window.TK = window.TK || {};

  /* The fifteen buildings, in the order the original BASIC reads them.
     lean = political leaning (1 far left … 5 far right), bias = pro-government sympathy,
     pts = points for holding it.  base loyalty = 3 - |lean - govt| + |lean - rebels| + bias */
  TK.BUILDINGS = [
    { key: 'GOV',  name: 'GOVERNMENT BUILDING', lean: 3, bias: 2, pts: 3, blurb: 'The civil service. Mildly loyal, rarely decisive.' },
    { key: 'RAD',  name: 'RADIO STATION',       lean: 3, bias: 0, pts: 3, blurb: 'Whoever holds the airwaves can turn soldiers on the streets.' },
    { key: 'NEWS', name: 'NEWSPAPER OFFICE',    lean: 3, bias: 0, pts: 2, blurb: 'One morning edition can sway the whole city.' },
    { key: 'POL',  name: 'POLICE STATION',      lean: 4, bias: 2, pts: 5, blurb: "The regime's enforcers. They seldom desert." },
    { key: 'MIL',  name: 'MILITARY HQ',         lean: 5, bias: 1, pts: 8, blurb: "Eight points and the army's loyalty. A hard nut." },
    { key: 'UNION',name: 'TRADES UNION',        lean: 1, bias: 0, pts: 5, blurb: "The workers' hall. A natural ally of the left." },
    { key: 'PAL',  name: 'XERXES PALACE',       lean: 3, bias: 6, pts: 9, blurb: 'Nine points — but you will probably never take it.' },
    { key: 'UNI',  name: 'UNIVERSITY',          lean: 1, bias: -2, pts: 4, blurb: 'The students despise the President. Usually.' },
    { key: 'AIR',  name: 'AIRPORT',             lean: 4, bias: 1, pts: 3, blurb: 'Control the runways and the supplies flow your way.' },
    { key: 'HOSP', name: 'HOSPITAL',            lean: 3, bias: 0, pts: 2, blurb: 'The wounded of both sides pass through here.' },
    { key: 'BANK', name: 'BANK',                lean: 3, bias: 3, pts: 1, blurb: "Only one point, but it can freeze an enemy's funds." },
    { key: 'SHOP', name: 'SHOPPING CENTRE',     lean: 4, bias: 2, pts: 1, blurb: 'The middle classes shop here. They like stability.' },
    { key: 'CATH', name: 'CATHEDRAL',           lean: 3, bias: -1, pts: 2, blurb: 'A sermon here can end a battle — or start one.' },
    { key: 'FACT', name: 'FACTORY',             lean: 2, bias: 1, pts: 3, blurb: 'The industrial heart of the city.' },
    { key: 'JAIL', name: 'JAIL',                lean: 3, bias: -2, pts: 1, blurb: 'Political prisoners wait here. They would be grateful.' },
  ];

  TK.IDEOLOGIES = [
    { name: 'COMMUNIST', line: 'Workers of the republic, unite!',        bg1: '#b3202a', bg2: '#9a1a22' },
    { name: 'SOCIALIST', line: 'A fair share for every citizen.',        bg1: '#20565a', bg2: '#1a474a' },
    { name: 'LIBERAL',   line: 'Free speech, free elections, free people.', bg1: '#2f6fd6', bg2: '#265cb5' },
    { name: 'RIGHTWING', line: 'Order, tradition and the free market.',  bg1: '#1f3b73', bg2: '#18305f' },
    { name: 'FASCIST',   line: 'One leader. One state. One will.',       bg1: '#232327', bg2: '#2e2e33' },
  ];

  TK.STRENGTH = [
    { name: 'VERY WEAK AND ABOUT TO FALL',          note: 'Popularity is on its knees. Even the police may desert.' },
    { name: 'WEAK AND UNPOPULAR',                   note: 'The crowds are restless. A well-timed push could break them.' },
    { name: 'REASONABLY SECURE',                    note: 'A fair fight. Choose your targets with care.' },
    { name: 'STABLE AND STRONG',                    note: 'Loyal troops and a compliant press. You will need the streets.' },
    { name: 'VERY SECURE AND HIGHLY POPULAR',       note: 'Only the boldest rising could hope to topple Xerxes now.' },
  ];

  /* Resistance 1 … 5 → how willing a building is to join the rebels */
  TK.MOODS = ['WILL', 'PROBABLY WILL', 'MIGHT', "PROBABLY WON'T", 'WILL NOT'];

  TK.COLOR = {
    red:   { name: 'RED',  main: '#d2372f', dark: '#8c1f1a', light: '#f0685c', deep: '#5a1310' },
    blue:  { name: 'BLUE', main: '#2f74d6', dark: '#1c4a99', light: '#74a8f5', deep: '#102c5e' },
    grey:  { name: 'NEUTRAL', main: '#9a9ea6', dark: '#5f636b', light: '#cfd2d8', deep: '#3a3d43' },
  };

  /* News events: the building's owner decides who the broadcast helps. */
  TK.NEWS = {
    RAD:  { rebel: 'MAKES A PRO-REBEL BROADCAST',       govt: 'MAKES A PRO-GOVERNMENT BROADCAST',  effect: 'flip',  count: 20 },
    NEWS: { rebel: 'RELEASES A PRO-REBEL NEWSFLASH',    govt: 'RELEASES A PRO-GOVERNMENT NEWSFLASH', effect: 'flip', count: 12 },
    AIR:  { rebel: 'FLIES SUPPLIES IN TO THE REBELS',   govt: 'FLIES SUPPLIES IN TO THE GOVERNMENT', effect: 'pop' },
    CATH: { rebel: 'PREACHES A PRO-REBEL SERMON',       govt: 'PREACHES A PRO-GOVERNMENT SERMON',  effect: 'flip', count: 10,
            neutral: 'MAKES A PLEA FOR AN END TO HOSTILITIES', neutralEffect: 'desert', neutralCount: 20 },
    HOSP: { rebel: 'GIVES HELP TO THE REBEL FORCES',    govt: 'GIVES HELP TO THE GOVERNMENT FORCES', effect: 'pop' },
    PAL:  { rebel: 'RECEIVES REBEL REINFORCEMENTS',     govt: 'RECEIVES GOVERNMENT REINFORCEMENTS', effect: 'flip', count: 12 },
    BANK: { rebel: 'FREEZES GOVERNMENT ASSETS',         govt: 'FREEZES REBEL ASSETS',               effect: 'pop' },
  };
  TK.NEWS_WEIGHTS = ['RAD', 'RAD', 'RAD', 'NEWS', 'NEWS', 'AIR', 'CATH', 'HOSP', 'PAL', 'BANK'];

  TK.NEWS_EFFECT_TEXT = {
    flipRebel: 'SOME GOVERNMENT FORCES MAY CHANGE SIDES',
    flipGovt:  'SOME REBEL FORCES MAY CHANGE SIDES',
    desert:    'SOME FORCES FROM EITHER SIDE MAY DESERT',
    popRebel:  'GOVERNMENT POPULARITY FALLS...........',
    popGovt:   'REBEL POPULARITY FALLS...........',
  };
})();

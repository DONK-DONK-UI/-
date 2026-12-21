'use strict';
const fs = require('node:fs');
const path = require('node:path');
// Based on the abstract contours in the user's V12 reference, with a coordinated palette.
const output = path.join(__dirname, '../public/assets/edition');
const base = fs.readFileSync(path.join(output, 'cover-01.svg'), 'utf8');
const palettes = [
  ['#d0c2b1', '#9d9385', '#565e56'],
  ['#d4d8be', '#9ba99c', '#4f6865'],
  ['#bbb5a8', '#81877b', '#414e48'],
  ['#b8c6bd', '#83998b', '#3b5d55'],
  ['#c5c2ab', '#909278', '#4d6052'],
];
palettes.forEach((colors, index) => {
  let svg = base;
  ['#aab8af', '#697f7c', '#314a4d'].forEach((source, i) => { svg = svg.replaceAll(source, colors[i]); });
  fs.writeFileSync(path.join(output, 'cover-0' + (index + 2) + '.svg'), svg);
});
console.log('Created five palette variants for the shared edition artwork.');

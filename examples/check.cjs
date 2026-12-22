// Synthetic values in grams. No photographs, model or network required.
const T = require('../profile-core.js');
const inputs = {labScheme: 'custom', labDesign: {sieves:[60,40,20,10,5,2,1,0.5,0.25,0.1,0.074],upper:120}, labMasses: '24 9 7 10 11 12 6 9 8 5 4 3'};
const lab = T.laboratory(inputs);
if (!lab.valid || !lab.fit.valid) throw Error(lab.errors.join(' / ') || lab.fit.reason);
const {total, D50, Mz, Sd, Sk, Ku, R, fit: {mu, Dc, r2}} = lab;
const result = {total, D50, Mz, Sd, Sk, Ku, R, mu, Dc, r2};
if (require.main === module) console.table(result);
module.exports = {inputs, result};

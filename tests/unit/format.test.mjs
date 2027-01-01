import assert from 'node:assert/strict';
import { utils } from '../helpers/load-core.mjs';

export default function (t) {
  t.test('UTIL-01 formatINRShort uses k/L/Cr correctly for paise inputs', function () {
    const cases = [
      [0, '₹0'],
      [5000, '₹50'],
      [35000, '₹350'],
      [99900, '₹999'],
      [100000, '₹1k'],
      [1234000, '₹12.3k'],
      [9434000, '₹94.3k'],
      [10000000, '₹1L'],
      [23000000, '₹2.3L'],
      [100000000, '₹10L'],
      [123000000, '₹12L'],
      [1000000000, '₹1Cr'],
      [2500000000, '₹2.5Cr'],
      [-9434000, '-₹94.3k']
    ];
    for (const [paise, expected] of cases) {
      assert.equal(utils.formatINRShort(paise), expected, 'formatINRShort(' + paise + ')');
    }
  });
}

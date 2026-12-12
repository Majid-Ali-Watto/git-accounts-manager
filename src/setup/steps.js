'use strict';
// Step titles shared by the "Add an account" steps.

const STEPS = 4;

/** The title of a step's picker or input box, e.g. "Add an account (2/4): SSH key". */
const title = (n, what) => `Add an account (${n}/${STEPS}): ${what}`;

module.exports = { STEPS, title };

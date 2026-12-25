'use strict';
// Step titles shared by the "Add an account" steps.

const { t } = require('../core');

const STEPS = 4;

/** The title of a step's picker or input box, e.g. "Add an account (2/4): SSH key". */
const title = (n, what) => t('Add an account ({0}/{1}): {2}', n, STEPS, what);

module.exports = { STEPS, title };

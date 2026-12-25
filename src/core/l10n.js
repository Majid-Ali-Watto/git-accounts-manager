'use strict';
// Text in the user's language. The English text is the key; values go in as {0}, {1}. extension.js plugs in VS Code's
// translations (l10n/), so core and lib need no vscode.

let translate = (text, ...values) => text.replace(/\{(\d+)\}/g, (_, i) => String(values[i]));

/** Text in the user's language, with {0}, {1}… replaced by the values. */
const t = (text, ...values) => translate(text, ...values);

const setTranslator = f => { translate = f; };

module.exports = { t, setTranslator };

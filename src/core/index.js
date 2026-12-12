'use strict';
// Pure logic: providers, ssh config, git remotes, gh output, the project file and folder rules, and judging a repo.
// No VS Code and no processes here, so `node --test` covers all of it.

module.exports = {
  ...require('./common'),
  ...require('./providers'),
  ...require('./ssh'),
  ...require('./remote'),
  ...require('./gh'),
  ...require('./project'),
  ...require('./identity'),
  ...require('./judge'),
};

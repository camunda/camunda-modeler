/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const path = require('node:path');

const c8ctl = require('../../c8ctl');

module.exports = {
  id: 'camundaProject',
  extensions: [ '.process-application' ],
  fileNames: [ 'camunda.json' ],
  process: async (item) => {
    return {
      type: 'camundaProject',
      resources: await resolve(path.dirname(item.file.path))
    };
  }
};

/**
 * Resolve the resources of a Camunda project, i.e. the files deployed with
 * it, as c8ctl does: the files `deployResources` selects or, without it, the
 * default scan filtered by `.c8ignore`. `explicit` tells whether
 * `deployResources` selected the files.
 *
 * @param { string } projectRoot
 *
 * @return { Promise<{
 *   explicit: boolean,
 *   selected: string[],
 *   error: string | null
 * }> }
 */
async function resolve(projectRoot) {
  try {
    const { files, deployResources } = await c8ctl.resolveProjectResources(projectRoot);

    return {
      explicit: deployResources,
      selected: files.sort(),
      error: null
    };
  } catch (error) {
    return {
      explicit: false,
      selected: [],

      // c8ctl's message suggests command line flags
      error: error.code === 'no-deployable-files' ? 'No deployable files found in the project.' : error.message
    };
  }
}

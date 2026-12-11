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

const log = require('../../log')('app:file-context:processors:camunda-project');

/**
 * What the Modeler shows for a c8ctl error code. c8ctl's messages are written
 * for the command line (paths, flags), so the full message goes to the log.
 */
const ERROR_MESSAGES = {
  'invalid-config': 'camunda.json is invalid. Check its JSON syntax and the "deployResources" patterns.',
  'empty-selection': '"deployResources" in camunda.json selects no files. Adjust the patterns to match at least one project file.',
  'read-error': 'A project file selected for deployment can\'t be read. Check that it exists and can be read.',
  'no-deployable-files': 'No deployable files found in the project.',
  'duplicate-resource-names': 'Several project files have the same name. Deployed files need unique names.'
};

const DEFAULT_ERROR_MESSAGE = 'The project files can\'t be resolved.';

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
 * default scan filtered by `.c8ignore`.
 *
 * @param { string } projectRoot
 *
 * @return { Promise<{
 *   selected: string[],
 *   error: string | null
 * }> }
 */
async function resolve(projectRoot) {
  try {
    const { files } = await c8ctl.resolveProjectResources(projectRoot);

    return {
      selected: files.sort(),
      error: null
    };
  } catch (error) {
    log.warn('failed to resolve project resources', projectRoot, error.message);

    return {
      selected: [],
      error: ERROR_MESSAGES[error.code] || DEFAULT_ERROR_MESSAGE
    };
  }
}

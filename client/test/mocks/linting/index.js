/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

export class Linter {
  constructor(options = {}) {
    const {
      modeler = 'desktop',
      plugins = []
    } = options;

    this._modeler = modeler;
    this._plugins = plugins;
  }

  getPlugins() {
    return this._plugins;
  }

  lint(contents) {
    if (contents === 'linting-errors') {
      return [
        {
          id: 'Task_1',
          message: 'foo'
        }
      ];
    }

    // report each configured rule, to verify which plugins are used
    if (contents === 'plugin-rules') {
      return this._plugins.flatMap(({ config = {} }) => {
        return Object.keys(config.rules || {}).map(rule => ({ id: rule, message: 'rule' }));
      });
    }

    return [];
  }
}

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
      return { reports: [
        {
          id: 'Task_1',
          message: 'foo',
          severity: 'error'
        }
      ], ruleErrors: [] };
    }

    return { reports: [], ruleErrors: [] };
  }
}

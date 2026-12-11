/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { isString } from 'min-dash';

import LintWorkerClient from './LintWorkerClient';

let nextLinterId = 0;


/**
 * Lints Camunda 8 BPMN diagrams in a Web Worker, keeping the main thread
 * responsive while (potentially expensive) rules run.
 *
 * Rules contributed by plug-ins are loaded into the worker as well
 * (cf. `createLintWorkerClient`), nothing is linted on the main thread.
 * If the worker fails, linting rejects with an error flagged `workerFailed`.
 */
export default class WorkerLinter {

  /**
   * @param {Object} options
   * @param {LintWorkerClient} options.client
   * @param {Array<Object>} [options.templates=[]] Camunda 8 element templates
   */
  constructor(options) {
    const {
      client,
      templates = []
    } = options;

    this._id = `linter-${ nextLinterId++ }`;

    this._client = client;
    this._templates = templates;
  }

  /**
   * @return {Array<Object>}
   */
  getTemplates() {
    return this._templates;
  }

  /**
   * Lint the given contents.
   *
   * @param {string|Object} contents XML or definitions
   *
   * @return {Promise<Array<Object>>}
   */
  async lint(contents) {
    const xml = isString(contents) ? contents : await toXML(contents);

    return this._client.lint(this._id, { templates: this._templates }, xml);
  }

  /**
   * Release resources held for this linter.
   */
  destroy() {
    this._client.destroy(this._id);
  }
}


/**
 * Create a client for the lint worker.
 *
 * @param {Object} [options]
 * @param { { name: string, script: string }[] } [options.plugins=[]] plug-in lint rules scripts
 *
 * @return {LintWorkerClient}
 */
export function createLintWorkerClient(options = {}) {
  return new LintWorkerClient(
    () => new Worker(new URL('./lint.worker.js', import.meta.url)),
    options
  );
}

async function toXML(definitions) {
  const { xml } = await definitions.$model.toXML(definitions);

  return xml;
}

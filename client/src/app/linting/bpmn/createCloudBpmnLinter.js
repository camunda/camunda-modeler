/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { Linter } from '@camunda/linting';

import { CloudElementTemplatesLinterPlugin } from 'bpmn-js-element-templates';


/**
 * Create the linter for Camunda 8 BPMN diagrams.
 *
 * Shared by the lint worker and the in-process fallback, so both lint with
 * the exact same configuration.
 *
 * @param {Object} [options]
 * @param {Array<Object>} [options.templates=[]] Camunda 8 element templates
 * @param {Array<Object>} [options.plugins=[]] bpmnlint plugins
 *
 * @return {Linter}
 */
export default function createCloudBpmnLinter(options = {}) {
  const {
    templates = [],
    plugins = []
  } = options;

  return new Linter({
    modeler: 'desktop',
    type: 'cloud',
    plugins: [
      ...plugins,
      CloudElementTemplatesLinterPlugin(templates)
    ]
  });
}

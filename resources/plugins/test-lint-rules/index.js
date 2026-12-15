/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

module.exports = {
  name: 'test-lint-rules',
  script: './dist/client.js',

  // DOM-free script, loaded into the lint worker (Camunda 8 BPMN)
  lintRules: './dist/lint-rules.js'
};

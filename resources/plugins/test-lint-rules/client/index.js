/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { registerClientPlugin } from 'camunda-modeler-plugin-helpers';

import { config, resolver } from '../.bpmnlintrc';

// Camunda 7 BPMN is linted in-process, Camunda 8 BPMN rules
// ship separately in `lint-rules/index.js`
registerClientPlugin({ config, resolver }, 'lintRules.bpmn');

/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

// registers like `camunda-modeler-plugin-helpers#registerClientPlugin`
window.plugins = window.plugins || [];

window.plugins.push({
  type: 'lintRules.cloud-bpmn',
  plugin: {
    config: {
      rules: {
        'fixture/rule': 'error'
      }
    },
    resolver: {
      resolveRule() {
        return () => ({ check() {} });
      }
    }
  }
});

window.plugins.push({
  type: 'lintRules.bpmn',
  plugin: {
    config: {
      rules: {
        'fixture/camunda-7-rule': 'error'
      }
    }
  }
});

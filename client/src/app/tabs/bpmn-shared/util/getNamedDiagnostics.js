/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';

/**
 * Get the diagnostics of a modeler, named after their elements unless a
 * report is named already.
 *
 * @param {Object} modeler
 *
 * @returns {Object[]}
 */
export default function getNamedDiagnostics(modeler) {
  const elementRegistry = modeler.get('elementRegistry');

  return modeler.get('diagnostics').get().map(report => {
    const element = !report.name && report.id && elementRegistry.get(report.id);

    const name = element && getBusinessObject(element).name;

    return name ? { ...report, name } : report;
  });
}

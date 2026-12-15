/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

/**
 * Make lint reports safe to send across threads.
 *
 * Reports may reference moddle elements (e.g. `report.data.node`), which are
 * neither meaningful nor cheap to clone outside of the linted document. These
 * are dropped; messages and properties panel entry ids, which are derived from
 * them, have already been computed at this point.
 *
 * @param {Array<Object>} reports
 *
 * @return {Array<Object>}
 */
export default function sanitizeReports(reports) {
  return JSON.parse(JSON.stringify(reports, (key, value) => {
    return isModdleElement(value) ? undefined : value;
  }));
}

function isModdleElement(value) {
  return !!value && typeof value === 'object' && typeof value.$instanceOf === 'function';
}

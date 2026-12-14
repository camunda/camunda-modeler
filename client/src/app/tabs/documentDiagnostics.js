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
 * Diagnostics of editors without a diagram `diagnostics` service: replace the
 * reports of a source and publish all reports of the document to the app.
 *
 * Reports are kept, by source, in the mutable `diagnostics` of the editor
 * cache; changing them is no editor state change.
 *
 * @param {Object} editor - cached editor component
 * @param {string} source
 * @param {Object[]} reports
 */
export function setDocumentDiagnostics(editor, source, reports) {
  const { diagnostics } = editor.getCached();

  diagnostics[ source ] = reports.map(report => ({ ...report, source }));

  editor.props.onAction('diagnostics-changed', {
    reports: Object.values(diagnostics).flat()
  });
}

/**
 * Apply the diagnostics the app produces for the document, by source.
 *
 * @param {Object} editor - cached editor component
 */
export function applyHostDiagnostics(editor) {
  Object.entries(editor.props.hostDiagnostics || {}).forEach(([ source, reports ]) => {
    setDocumentDiagnostics(editor, source, reports);
  });
}

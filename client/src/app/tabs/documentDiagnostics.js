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
 * reports of the given sources and publish all reports once to the app.
 *
 * Reports are kept, by source, in the mutable `diagnostics` of the editor
 * cache; changing them is no editor state change.
 *
 * @param {Object} editor - cached editor component
 * @param {Object<string, Object[]>} sources
 */
export function setDocumentDiagnostics(editor, sources) {
  const { diagnostics } = editor.getCached();

  Object.entries(sources).forEach(([ source, reports ]) => {
    diagnostics[ source ] = reports.map(report => ({ ...report, source }));
  });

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
  if (editor.props.hostDiagnostics) {
    setDocumentDiagnostics(editor, editor.props.hostDiagnostics);
  }
}

/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { expect } from 'chai';

import getNamedDiagnostics from '../getNamedDiagnostics';


describe('getNamedDiagnostics', function() {

  it('should name reports after their elements', function() {

    // given
    const elementReport = { id: 'Task_1', source: 'configuration-validation', severity: 'warning', message: 'Invalid' };
    const namedReport = { id: 'Task_1', name: 'Named', source: 'lint', severity: 'error', message: 'Lint' };
    const diagramReport = { source: 'lint', rule: 'foo', severity: 'warning', message: 'Rule failed' };

    const modeler = createModeler([ elementReport, namedReport, diagramReport ]);

    // when
    const reports = getNamedDiagnostics(modeler);

    // then
    expect(reports).to.eql([
      { ...elementReport, name: 'Send invoice' },
      namedReport,
      diagramReport
    ]);
  });

});


// helpers //////////

function createModeler(reports) {
  const services = {
    diagnostics: { get: () => reports },
    elementRegistry: {
      get: id => id === 'Task_1' ? { businessObject: { name: 'Send invoice' } } : undefined
    }
  };

  return { get: name => services[ name ] };
}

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

import sanitizeReports from '../sanitizeReports';


describe('linting/bpmn - sanitizeReports', function() {

  it('should drop moddle elements', function() {

    // given
    const node = {
      $type: 'bpmn:Task',
      $instanceOf() {}
    };

    const reports = [
      {
        id: 'Task_1',
        message: 'foo',
        data: {
          type: 'camunda.someError',
          node,
          nodes: [ node ]
        }
      }
    ];

    // when
    const sanitized = sanitizeReports(reports);

    // then
    expect(sanitized).to.eql([
      {
        id: 'Task_1',
        message: 'foo',
        data: {
          type: 'camunda.someError',
          nodes: [ null ]
        }
      }
    ]);
  });


  it('should keep plain data', function() {

    // given
    const reports = [
      {
        id: 'Task_1',
        path: [ 'extensionElements', 'values', 0 ],
        propertiesPanel: { entryIds: [ 'taskDefinitionType' ] },
        data: { fix: { value: 'foo' } }
      }
    ];

    // when
    const sanitized = sanitizeReports(reports);

    // then
    expect(sanitized).to.eql(reports);
  });

});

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

import LintWorkerClient from '../LintWorkerClient';


describe('linting/bpmn - lint.worker', function() {

  let client;

  beforeEach(function() {
    client = new LintWorkerClient(
      () => new Worker(new URL('../lint.worker.js', import.meta.url))
    );
  });

  afterEach(function() {
    client._fail();
  });


  it('should lint', async function() {

    // when
    const results = await client.lint('linter-1', { templates: [], plugins: [] }, 'linting-errors');

    // then
    expect(results).to.eql([ { id: 'Task_1', message: 'foo' } ]);
  });


  it('should keep linter across lints', async function() {

    // given
    await client.lint('linter-1', { templates: [], plugins: [] }, '<xml />');

    // when
    const results = await client.lint('linter-1', { templates: [], plugins: [] }, 'linting-errors');

    // then
    expect(results).to.have.length(1);
  });

});

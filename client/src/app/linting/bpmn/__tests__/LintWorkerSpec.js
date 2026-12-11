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


  describe('plug-ins', function() {

    const FIXTURES = '/base/src/app/linting/bpmn/__tests__/fixtures/lint-rules';

    const REGISTER_RULE = `
      window.plugins.push({
        type: 'lintRules.cloud-bpmn',
        plugin: { config: { rules: { 'injected/rule': 'error' } } }
      });
    `;

    function createClient(plugins) {
      return new LintWorkerClient(
        () => new Worker(new URL('../lint.worker.js', import.meta.url)),
        { plugins }
      );
    }


    it('should lint with plug-in rules', async function() {

      // given
      client = createClient([
        { name: 'fixture', script: `${ FIXTURES }/lint-rules.js` }
      ]);

      // when
      const results = await client.lint('linter-1', { templates: [] }, 'plugin-rules');

      // then
      const ids = results.map(({ id }) => id);

      expect(ids).to.include('fixture/rule');
      expect(ids).not.to.include('fixture/camunda-7-rule');
    });


    it('should report plug-in that fails to load', async function() {

      // given
      client = createClient([
        { name: 'broken', script: `${ FIXTURES }/broken-lint-rules.js` },
        { name: 'missing', script: `${ FIXTURES }/missing.js` },
        { name: 'fixture', script: `${ FIXTURES }/lint-rules.js` }
      ]);

      const errors = [];

      client.onPluginError(error => errors.push(error));

      // when
      const results = await client.lint('linter-1', { templates: [] }, 'plugin-rules');

      // then
      expect(errors.map(({ name }) => name)).to.eql([ 'broken', 'missing' ]);
      expect(errors[0].message).to.include('broken lint rules');

      const ids = results.map(({ id }) => id);

      expect(ids).to.include('fixture/rule');
      expect(ids).not.to.include('broken/rule');
    });



    [
      [ 'remote', 'https://example.com/lint-rules.js' ],
      [ 'protocol-relative', '//example.com/lint-rules.js' ],
      [ 'data', `data:text/javascript,${ encodeURIComponent(REGISTER_RULE) }` ],
      [ 'blob', () => URL.createObjectURL(new Blob([ REGISTER_RULE ], { type: 'text/javascript' })) ]
    ].forEach(([ name, script ]) => {

      it(`should not load non-local plug-in (${ name })`, async function() {

        // given
        client = createClient([
          { name, script: typeof script === 'function' ? script() : script }
        ]);

        const errors = [];

        client.onPluginError(error => errors.push(error));

        // when
        const results = await client.lint('linter-1', { templates: [] }, 'plugin-rules');

        // then
        expect(errors).to.have.length(1);
        expect(errors[0]).to.include({ name });
        expect(errors[0].message).to.include('non-local script');

        expect(results.map(({ id }) => id)).not.to.include('injected/rule');
      });

    });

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

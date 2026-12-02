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
import * as sinon from 'sinon';

import WorkerLinter, {
  parseRuleName,
  splitPlugins
} from '../WorkerLinter';


describe('linting/bpmn - WorkerLinter', function() {

  afterEach(sinon.restore);


  describe('#lint', function() {

    it('should lint XML in worker', async function() {

      // given
      const client = createClient({ results: [ { id: 'Task_1' } ] });

      const linter = new WorkerLinter({ client });

      // when
      const results = await linter.lint('<xml />');

      // then
      expect(results).to.eql([ { id: 'Task_1' } ]);
      expect(client.lint).to.have.been.calledOnceWith(sinon.match.string, sinon.match.object, '<xml />');
    });


    it('should serialize definitions for worker', async function() {

      // given
      const client = createClient();

      const linter = new WorkerLinter({ client });

      const definitions = createDefinitions('<serialized />');

      // when
      await linter.lint(definitions);

      // then
      expect(client.lint).to.have.been.calledOnceWith(sinon.match.string, sinon.match.object, '<serialized />');
    });


    it('should pass templates to worker', async function() {

      // given
      const client = createClient();

      const templates = [ { id: 'template' } ];

      const linter = new WorkerLinter({ client, templates });

      // when
      await linter.lint('<xml />');

      // then
      expect(client.lint.firstCall.args[1]).to.eql({
        templates,
        plugins: []
      });
    });


    it('should merge results of plugin rules', async function() {

      // given
      const client = createClient({ results: [ { id: 'Worker' } ] });

      const linter = new WorkerLinter({
        client,
        plugins: [ createPlugin({ 'custom/rule': 'error' }) ]
      });

      // when
      const results = await linter.lint('linting-errors');

      // then
      expect(results).to.eql([
        { id: 'Worker' },
        { id: 'Task_1', message: 'foo' }
      ]);
    });


    it('should lint in-process if worker failed', async function() {

      // given
      const client = createClient({ error: workerFailed() });

      const linter = new WorkerLinter({ client });

      sinon.stub(console, 'warn');

      // when
      const results = await linter.lint('linting-errors');

      // then
      expect(results).to.eql([ { id: 'Task_1', message: 'foo' } ]);
    });


    it('should lint in-process if worker is disabled', async function() {

      // given
      const client = createClient({ disabled: true });

      const linter = new WorkerLinter({ client });

      // when
      await linter.lint('linting-errors');

      // then
      expect(client.lint).not.to.have.been.called;
    });


    it('should throw lint error', async function() {

      // given
      const client = createClient({ error: new Error('lint failed') });

      const linter = new WorkerLinter({ client });

      // when
      const error = await linter.lint('<xml />').catch(error => error);

      // then
      expect(error.message).to.eql('lint failed');
    });

  });


  describe('#destroy', function() {

    it('should release linter in worker', async function() {

      // given
      const client = createClient();

      const linter = new WorkerLinter({ client });

      await linter.lint('<xml />');

      // when
      linter.destroy();

      // then
      expect(client.destroy).to.have.been.calledOnceWith(client.lint.firstCall.args[0]);
    });

  });


  describe('#getPlugins', function() {

    it('should return plugins', function() {

      // given
      const plugins = [ createPlugin({ 'custom/rule': 'error' }) ];

      // when
      const linter = new WorkerLinter({ client: createClient(), plugins });

      // then
      expect(linter.getPlugins()).to.equal(plugins);
    });

  });


  describe('#getTemplates', function() {

    it('should return templates', function() {

      // given
      const templates = [ { id: 'template' } ];

      // when
      const linter = new WorkerLinter({ client: createClient(), templates });

      // then
      expect(linter.getTemplates()).to.equal(templates);
    });

  });


  describe('splitPlugins', function() {

    it('should run rules provided by plugin in-process', function() {

      // given
      const plugin = createPlugin({ 'custom/rule': 'error' });

      // when
      const { localPlugins, workerPlugins } = splitPlugins([ plugin ]);

      // then
      expect(localPlugins).to.eql([
        { config: { rules: { 'custom/rule': 'error' } }, resolver: plugin.resolver }
      ]);
      expect(workerPlugins).to.be.empty;
    });


    it('should forward configuration of built-in rules to worker', function() {

      // given
      const plugin = createPlugin({ 'bpmnlint/label-required': 'off' });

      // when
      const { localPlugins, workerPlugins } = splitPlugins([ plugin ]);

      // then
      expect(localPlugins).to.be.empty;
      expect(workerPlugins).to.eql([
        { config: { rules: { 'bpmnlint/label-required': 'off' } } }
      ]);
    });


    it('should forward extended configuration to worker', function() {

      // given
      const plugin = {
        config: { extends: 'bpmnlint:recommended' }
      };

      // when
      const { workerPlugins } = splitPlugins([ plugin ]);

      // then
      expect(workerPlugins).to.eql([
        { config: { extends: 'bpmnlint:recommended', rules: {} } }
      ]);
    });

  });


  describe('parseRuleName', function() {

    [
      [ 'label-required', 'bpmnlint', 'label-required' ],
      [ 'bpmnlint/label-required', 'bpmnlint', 'label-required' ],
      [ 'custom/rule', 'bpmnlint-plugin-custom', 'rule' ],
      [ 'bpmnlint-plugin-custom/rule', 'bpmnlint-plugin-custom', 'rule' ],
      [ '@scope/custom/rule', '@scope/bpmnlint-plugin-custom', 'rule' ]
    ].forEach(([ name, pkg, ruleName ]) => {

      it(name, function() {

        // when
        const result = parseRuleName(name);

        // then
        expect(result).to.eql({ pkg, ruleName });
      });

    });

  });

});


// helpers //////////

function createClient({ results = [], error = null, disabled = false } = {}) {
  return {
    isDisabled: sinon.stub().returns(disabled),
    lint: error ? sinon.stub().rejects(error) : sinon.stub().resolves(results),
    destroy: sinon.spy()
  };
}

function createPlugin(rules) {
  return {
    config: { rules },
    resolver: {
      resolveRule(pkg, ruleName) {
        if (pkg === 'bpmnlint-plugin-custom') {
          return () => ({ check() {} });
        }

        throw new Error(`cannot resolve <${ pkg }/${ ruleName }>`);
      },
      resolveConfig() {
        throw new Error('not bundled');
      }
    }
  };
}

function createDefinitions(xml) {
  return {
    $model: {
      toXML: sinon.stub().resolves({ xml })
    }
  };
}

function workerFailed() {
  return Object.assign(new Error('worker failed'), { workerFailed: true });
}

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

import WorkerLinter from '../WorkerLinter';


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
      expect(client.lint.firstCall.args[1]).to.eql({ templates });
    });


    it('should reject if worker failed', async function() {

      // given
      const client = createClient({ error: workerFailed() });

      const linter = new WorkerLinter({ client });

      // when
      const error = await linter.lint('linting-errors').catch(error => error);

      // then
      expect(error.workerFailed).to.be.true;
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

});


// helpers //////////

function createClient({ results = [], error = null } = {}) {
  return {
    lint: error ? sinon.stub().rejects(error) : sinon.stub().resolves(results),
    destroy: sinon.spy()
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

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

import LintWorkerClient from '../LintWorkerClient';


describe('linting/bpmn - LintWorkerClient', function() {

  it('should register linter once', async function() {

    // given
    const worker = new FakeWorker();

    const client = new LintWorkerClient(() => worker);

    // when
    await Promise.all([
      client.lint('linter-1', { templates: [] }, '<a />'),
      client.lint('linter-1', { templates: [] }, '<b />')
    ]);

    // then
    expect(worker.messages.map(({ action }) => action)).to.eql([ 'create', 'lint', 'lint' ]);
  });


  it('should load plug-ins on start', async function() {

    // given
    const worker = new FakeWorker();

    const plugins = [ { name: 'foo', script: 'foo/lint-rules.js' } ];

    const client = new LintWorkerClient(() => worker, { plugins });

    // when
    await client.lint('linter-1', { templates: [] }, '<a />');

    // then
    expect(worker.messages[0]).to.eql({ action: 'init', plugins });
    expect(worker.messages.map(({ action }) => action)).to.eql([ 'init', 'create', 'lint' ]);
  });


  it('should report plug-in error once', async function() {

    // given
    const worker = new FakeWorker();

    const client = new LintWorkerClient(() => worker);

    const listener = sinon.spy();

    client.onPluginError(listener);

    await client.lint('linter-1', {}, '<xml />');

    // when
    worker.reportPluginError({ name: 'foo', message: 'failed' });
    worker.reportPluginError({ name: 'foo', message: 'failed' });

    // then
    expect(listener).to.have.been.calledOnceWith({ name: 'foo', message: 'failed' });
  });


  it('should resolve with results', async function() {

    // given
    const worker = new FakeWorker(() => ({ results: [ { id: 'Task_1' } ] }));

    const client = new LintWorkerClient(() => worker);

    // when
    const results = await client.lint('linter-1', {}, '<xml />');

    // then
    expect(results).to.eql([ { id: 'Task_1' } ]);
  });


  it('should reject with lint error', async function() {

    // given
    const worker = new FakeWorker(() => ({ error: { message: 'lint failed' } }));

    const client = new LintWorkerClient(() => worker);

    // when
    const error = await client.lint('linter-1', {}, '<xml />').catch(error => error);

    // then
    expect(error.message).to.eql('lint failed');
    expect(error.workerFailed).not.to.exist;
  });


  it('should reject if worker cannot be created', async function() {

    // given
    const client = new LintWorkerClient(() => {
      throw new Error('no worker');
    });

    // when
    const error = await client.lint('linter-1', {}, '<xml />').catch(error => error);

    // then
    expect(error.workerFailed).to.be.true;
  });


  it('should reject pending lints if worker failed', async function() {

    // given
    const worker = new FakeWorker(null);

    const client = new LintWorkerClient(() => worker);

    const lint = client.lint('linter-1', {}, '<xml />').catch(error => error);

    // when
    worker.fail();

    // then
    const error = await lint;

    expect(error.workerFailed).to.be.true;
  });


  it('should disable worker that failed before answering', async function() {

    // given
    const worker = new FakeWorker(null);

    const client = new LintWorkerClient(() => worker);

    const lint = client.lint('linter-1', {}, '<xml />').catch(() => {});

    // when
    worker.fail();

    // then
    await lint;

    expect(client.isDisabled()).to.be.true;
  });


  it('should reject with worker failure if worker cannot load linter', async function() {

    // given
    const worker = new FakeWorker(() => ({ error: { message: 'document is not defined' }, workerFailed: true }));

    const client = new LintWorkerClient(() => worker);

    // when
    const error = await client.lint('linter-1', {}, '<xml />').catch(error => error);

    // then
    expect(error.workerFailed).to.be.true;
  });


  it('should disable worker that cannot load linter', async function() {

    // given
    const worker = new FakeWorker(() => ({ error: { message: 'document is not defined' }, workerFailed: true }));

    const client = new LintWorkerClient(() => worker);

    // when
    await client.lint('linter-1', {}, '<xml />').catch(() => {});

    // then
    expect(client.isDisabled()).to.be.true;
    expect(worker.terminated).to.be.true;
  });


  it('should restart crashed worker', async function() {

    // given
    const workers = [ new FakeWorker(), new FakeWorker() ];

    const createWorker = sinon.spy(() => workers[ createWorker.callCount - 1 ]);

    const client = new LintWorkerClient(createWorker);

    await client.lint('linter-1', {}, '<xml />');

    workers[0].fail();

    // when
    await client.lint('linter-1', {}, '<xml />');

    // then
    expect(client.isDisabled()).to.be.false;
    expect(workers[1].messages.map(({ action }) => action)).to.eql([ 'create', 'lint' ]);
  });


  it('should destroy linter', async function() {

    // given
    const worker = new FakeWorker();

    const client = new LintWorkerClient(() => worker);

    await client.lint('linter-1', {}, '<xml />');

    // when
    client.destroy('linter-1');

    // then
    expect(worker.messages.pop()).to.eql({ action: 'destroy', linterId: 'linter-1' });
  });

});


// helpers //////////

/**
 * A worker answering lint requests with the given response,
 * or not at all if the response is `null`.
 */
class FakeWorker extends EventTarget {

  constructor(respond = () => ({ results: [] })) {
    super();

    this.messages = [];
    this.terminated = false;

    this._respond = respond;
  }

  postMessage(message) {
    this.messages.push(message);

    if (message.action !== 'lint' || !this._respond) {
      return;
    }

    const response = this._respond(message);

    Promise.resolve().then(() => {
      this.dispatchEvent(new MessageEvent('message', {
        data: { id: message.id, ...response }
      }));
    });
  }

  terminate() {
    this.terminated = true;
  }

  fail() {
    this.dispatchEvent(new ErrorEvent('error', { message: 'worker failed' }));
  }

  reportPluginError(pluginError) {
    this.dispatchEvent(new MessageEvent('message', {
      data: { pluginError }
    }));
  }
}

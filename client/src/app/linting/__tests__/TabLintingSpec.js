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

import { waitFor } from '@testing-library/react';

import TabLinting from '../TabLinting';

const { spy } = sinon;


describe('TabLinting', function() {

  const tab = {
    id: 'tab-1',
    type: 'cloud-bpmn',
    file: { contents: 'file-contents', path: null }
  };

  function createLinter(results = []) {
    return {
      lint: spy(() => results),
      destroy: spy()
    };
  }


  describe('#lint', function() {

    it('should lint contents', async function() {

      // given
      const linter = createLinter([ { id: 'foo' } ]);

      const linting = new TabLinting({ createLinter: () => linter });

      // when
      const results = await linting.lint(tab, 'contents');

      // then
      expect(results).to.eql([ { id: 'foo' } ]);
      expect(linter.lint).to.have.been.calledOnceWith('contents');
    });


    it('should lint file contents by default', async function() {

      // given
      const linter = createLinter();

      const linting = new TabLinting({ createLinter: () => linter });

      // when
      await linting.lint(tab);

      // then
      expect(linter.lint).to.have.been.calledOnceWith('file-contents');
    });


    it('should return no results without linter', async function() {

      // given
      const linting = new TabLinting({ createLinter: () => null });

      // when
      const results = await linting.lint(tab);

      // then
      expect(results).to.eql([]);
    });

  });


  describe('#getLinter', function() {

    it('should build linter for tab', async function() {

      // given
      const linter = createLinter();

      const createLinterSpy = spy(() => linter);

      const linting = new TabLinting({ createLinter: createLinterSpy });

      // when
      const result = await linting.getLinter(tab);

      // then
      expect(result).to.equal(linter);
      expect(createLinterSpy).to.have.been.calledOnceWith(tab);
    });


    it('should reuse linter', async function() {

      // given
      const createLinterSpy = spy(() => createLinter());

      const linting = new TabLinting({ createLinter: createLinterSpy });

      // when
      await linting.getLinter(tab);
      await linting.getLinter(tab);

      // then
      expect(createLinterSpy).to.have.been.calledOnce;
    });


    it('should share in-flight build', async function() {

      // given
      const createLinterSpy = spy(() => Promise.resolve(createLinter()));

      const linting = new TabLinting({ createLinter: createLinterSpy });

      // when
      await Promise.all([
        linting.getLinter(tab),
        linting.getLinter(tab)
      ]);

      // then
      expect(createLinterSpy).to.have.been.calledOnce;
    });


    it('should build linter per tab', async function() {

      // given
      const createLinterSpy = spy(() => createLinter());

      const linting = new TabLinting({ createLinter: createLinterSpy });

      // when
      await linting.getLinter(tab);
      await linting.getLinter({ ...tab, id: 'tab-2' });

      // then
      expect(createLinterSpy).to.have.been.calledTwice;
    });

  });


  describe('#dispose', function() {

    it('should destroy linter', async function() {

      // given
      const linter = createLinter();

      const linting = new TabLinting({ createLinter: () => linter });

      await linting.getLinter(tab);

      // when
      linting.dispose(tab);

      // then
      await waitFor(() => {
        expect(linter.destroy).to.have.been.calledOnce;
      });
    });


    it('should rebuild linter', async function() {

      // given
      const createLinterSpy = spy(() => createLinter());

      const linting = new TabLinting({ createLinter: createLinterSpy });

      await linting.getLinter(tab);

      // when
      linting.dispose(tab);

      await linting.getLinter(tab);

      // then
      expect(createLinterSpy).to.have.been.calledTwice;
    });


    it('should handle linter without destroy', async function() {

      // given
      const linting = new TabLinting({ createLinter: () => ({ lint: () => [] }) });

      await linting.getLinter(tab);

      // when
      const dispose = () => linting.dispose(tab);

      // then
      expect(dispose).not.to.throw();
    });


    it('should handle unknown tab', function() {

      // given
      const linting = new TabLinting({ createLinter: () => createLinter() });

      // when
      const dispose = () => linting.dispose(tab);

      // then
      expect(dispose).not.to.throw();
    });

  });


  describe('#getResults', function() {

    it('should return content results', function() {

      // given
      const linting = new TabLinting({
        createLinter: () => null,
        additionalSources: []
      });

      const contentResults = [ { id: 'foo' } ];

      // when
      const results = linting.getResults(tab, contentResults, {});

      // then
      expect(results).to.equal(contentResults);
    });


    it('should return stable empty results', function() {

      // given
      const linting = new TabLinting({
        createLinter: () => null,
        additionalSources: []
      });

      // when
      const results = linting.getResults(tab, undefined, {});

      // then
      expect(results).to.be.empty;
      expect(results).to.equal(linting.getResults(tab, undefined, {}));
    });


    it('should add additional results', function() {

      // given
      const appState = { foo: 'bar' };

      const source = spy(() => () => [ { id: 'additional' } ]);

      const linting = new TabLinting({
        createLinter: () => null,
        additionalSources: [ source ]
      });

      // when
      const results = linting.getResults(tab, [ { id: 'content' } ], appState);

      // then
      expect(source).to.have.been.calledOnceWith(appState);

      expect(results).to.eql([
        { id: 'content' },
        { id: 'additional' }
      ]);
    });

  });

});


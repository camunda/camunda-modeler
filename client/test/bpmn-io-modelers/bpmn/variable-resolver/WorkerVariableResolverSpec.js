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

import sinon from 'sinon';

import TestContainer from 'mocha-test-container-support';

import Modeler from 'bpmn-js/lib/Modeler';

import EventBus from 'diagram-js/lib/core/EventBus';

import ZeebeModdle from 'zeebe-bpmn-moddle/resources/zeebe.json';

import {
  ZeebeVariableResolver,
  ZeebeVariableResolverModule
} from '@bpmn-io/variable-resolver';

import workerVariableResolverModule from '../../../../src/app/tabs/cloud-bpmn/modeler/features/variable-resolver';

import { indexById } from '../../../../src/app/tabs/cloud-bpmn/modeler/features/variable-resolver/marshal';

import { createInThreadWorker } from './InThreadWorker';

import ioMappingsXML from './fixtures/ioMappings.bpmn';
import complexXML from './fixtures/complex.bpmn';
import usedVariablesScopesXML from './fixtures/used-variables.scopes.bpmn';
import readWriteHierarchicalXML from './fixtures/read-write.hierarchical.bpmn';
import agenticAdHocSubProcessXML from './fixtures/ad-hoc-sub-process.agentic.bpmn';


describe('WorkerVariableResolver', function() {

  let container, modeler, worker, createWorker;

  beforeEach(function() {
    container = TestContainer.get(this);

    worker = null;

    createWorker = sinon.spy(() => {
      worker = createInThreadWorker();

      sinon.spy(worker, 'postMessage');

      return worker;
    });
  });

  afterEach(function() {
    if (modeler) {
      modeler.destroy();
      modeler = null;
    }
  });

  async function bootstrap(xml, config = { createWorker: () => createWorker() }) {
    modeler = new Modeler({
      container,
      additionalModules: [
        ZeebeVariableResolverModule,
        workerVariableResolverModule
      ],
      moddleExtensions: {
        zeebe: ZeebeModdle
      },
      variableResolver: config
    });

    await modeler.importXML(xml);

    return modeler.get('variableResolver');
  }

  function getResolveRequests() {
    if (!worker) {
      return [];
    }

    return worker.postMessage.getCalls()
      .map(call => call.args[0])
      .filter(message => message.type === 'resolve');
  }


  describe('resolution', function() {

    let variableResolver;

    beforeEach(async function() {
      variableResolver = await bootstrap(ioMappingsXML);
    });


    it('should create worker lazily', function() {

      // then
      expect(createWorker).not.to.have.been.called;
    });


    it('should resolve in worker', async function() {

      // when
      const variables = await variableResolver.getVariables();

      // then
      expect(getResolveRequests()).to.have.length(1);
      expect(variables['Process_1uplrf7']).not.to.be.empty;
    });


    it('should not fire <variableResolver.parseVariables> on main thread', async function() {

      // given
      const spy = sinon.spy();

      modeler.get('eventBus').on('variableResolver.parseVariables', spy);

      // when
      await variableResolver.getVariables();

      // then
      expect(spy).not.to.have.been.called;
    });


    it('should resolve raw and parsed variables at once', async function() {

      // when
      await variableResolver.getRawVariables();
      await variableResolver.getVariables();

      // then
      expect(getResolveRequests()).to.have.length(1);
    });


    it('should map to live elements', async function() {

      // when
      const variables = await variableResolver.getVariables();

      // then
      const elementsById = indexById(modeler.getDefinitions());

      const references = Object.values(variables).flat().flatMap(variable => [
        ...variable.origin,
        variable.scope,
        ...(variable.usedBy || []).filter(usage => typeof usage !== 'string')
      ]).filter(Boolean);

      expect(references).not.to.be.empty;

      for (const reference of references) {
        expect(elementsById.get(reference.id)).to.equal(reference);
      }
    });


    it('should map base provider', async function() {

      // when
      const variables = Object.values(await variableResolver.getVariables()).flat();

      // then
      const output = variables.find(variable => variable.name === 'output1');

      expect(output.provider).to.eql([ variableResolver._baseExtractor ]);
    });


    it('should map registered provider', async function() {

      // given
      const provider = {
        getVariables(element) {
          if (element.id === 'singleOriginTask') {
            return [ { name: 'provided', type: 'String' } ];
          }
        }
      };

      variableResolver.registerProvider(provider);

      // when
      const variables = Object.values(await variableResolver.getVariables()).flat();

      // then
      const provided = variables.find(variable => variable.name === 'provided');

      expect(provided.provider).to.eql([ provider ]);
      expect(provided.origin).to.eql([
        modeler.get('elementRegistry').get('singleOriginTask').businessObject
      ]);
    });


    it('should call providers with live elements', async function() {

      // given
      const elements = [];

      variableResolver.registerProvider({
        getVariables(element) {
          elements.push(element);
        }
      });

      // when
      await variableResolver.getVariables();

      // then
      const elementsById = indexById(modeler.getDefinitions());

      expect(elements).not.to.be.empty;

      for (const element of elements) {
        expect(elementsById.get(element.id)).to.equal(element);
      }
    });


    it('should coalesce requests while resolving', async function() {

      // given
      const first = variableResolver.getVariables();

      await waitFor(() => getResolveRequests().length === 1);

      // when
      variableResolver.invalidateCache();
      variableResolver.getVariables();

      variableResolver.invalidateCache();
      variableResolver.getVariables();

      variableResolver.invalidateCache();
      const last = variableResolver.getVariables();

      await Promise.all([ first, last ]);

      // then
      expect(getResolveRequests()).to.have.length(2);
    });


    it('should coalesce synchronous requests', async function() {

      // when
      const first = variableResolver.getVariables();

      variableResolver.invalidateCache();
      const last = variableResolver.getVariables();

      await Promise.all([ first, last ]);

      // then
      expect(getResolveRequests()).to.have.length(1);
    });


    it('should resolve latest state', async function() {

      // given
      const task = modeler.get('elementRegistry').get('singleOriginTask');

      const first = variableResolver.getVariables();

      // when
      modeler.get('modeling').updateProperties(task, { id: 'renamedTask' });

      const last = await variableResolver.getVariables();
      await first;

      // then
      const originIds = Object.values(last).flat()
        .flatMap(variable => variable.origin)
        .map(origin => origin.id);

      expect(originIds).to.include('renamedTask');
      expect(originIds).not.to.include('singleOriginTask');
    });


    it('should drop removed elements', async function() {

      // given
      const task = modeler.get('elementRegistry').get('singleOriginTask');

      const pending = variableResolver.getVariables();

      // when
      modeler.get('modeling').removeShape(task);

      const variables = await pending;

      // then
      const references = Object.values(variables).flat().flatMap(variable => [
        ...variable.origin,
        ...(variable.usedBy || [])
      ]);

      expect(references).not.to.include(undefined);
      expect(references).not.to.include(task.businessObject);
    });

  });


  describe('equivalence', function() {

    const fixtures = {
      'ioMappings.bpmn': ioMappingsXML,
      'complex.bpmn': complexXML,
      'used-variables.scopes.bpmn': usedVariablesScopesXML,
      'read-write.hierarchical.bpmn': readWriteHierarchicalXML,
      'ad-hoc-sub-process.agentic.bpmn': agenticAdHocSubProcessXML
    };

    for (const [ name, xml ] of Object.entries(fixtures)) {

      it(`should resolve <${ name }> like main thread resolver`, async function() {

        // given
        const variableResolver = await bootstrap(xml);

        const mainThreadResolver = new ZeebeVariableResolver(new EventBus(), modeler);

        variableResolver.providers.forEach(provider => mainThreadResolver.registerProvider(provider));

        // when
        const variables = await variableResolver.getVariables();

        // then
        const expected = await mainThreadResolver.getVariables();

        expect(dump(variables, variableResolver)).to.eql(dump(expected, mainThreadResolver));
      });

    }

  });


  describe('fallback', function() {

    beforeEach(function() {
      sinon.stub(console, 'warn');
    });

    afterEach(function() {
      console.warn.restore();
    });


    describe('without worker', function() {

      let variableResolver;

      beforeEach(async function() {
        variableResolver = await bootstrap(ioMappingsXML, {
          createWorker: () => {
            throw new Error('no worker');
          }
        });
      });


      it('should resolve on main thread', async function() {

        // given
        const spy = sinon.spy();

        modeler.get('eventBus').on('variableResolver.parseVariables', spy);

        // when
        await variableResolver.getVariables();

        // then
        expect(spy).to.have.been.calledOnce;
      });


      it('should warn', async function() {

        // when
        await variableResolver.getVariables();

        // then
        expect(console.warn).to.have.been.calledOnce;
      });

    });


    describe('on worker error', function() {

      it('should resolve on main thread', async function() {

        // given
        const variableResolver = await bootstrap(ioMappingsXML, {
          createWorker: () => {
            const listeners = {};

            return {
              addEventListener: (type, listener) => listeners[type] = listener,
              postMessage: (message) => {
                if (message.type === 'resolve') {
                  setTimeout(() => listeners.error({ message: 'boom' }));
                }
              },
              terminate: () => {}
            };
          }
        });

        // when
        const variables = await variableResolver.getVariables();

        // then
        expect(variables['Process_1uplrf7']).not.to.be.empty;
      });

    });

  });

});


// helpers //////////

async function waitFor(condition) {
  while (!condition()) {
    await new Promise(resolve => setTimeout(resolve));
  }
}

/**
 * Dump variables into a comparable, stable form.
 */
function dump(value, resolver, stack = []) {

  if (value === null || typeof value !== 'object') {
    return typeof value === 'function'
      ? (value === resolver._baseExtractor ? '<base>' : undefined)
      : value;
  }

  if (typeof value.$instanceOf === 'function') {
    return '#' + (value.id || value.$type);
  }

  const providerIndex = resolver.providers.indexOf(value);

  if (providerIndex !== -1) {
    return `<provider ${ providerIndex }>`;
  }

  if (stack.includes(value)) {
    return '<cycle>';
  }

  const nextStack = [ ...stack, value ];

  if (Array.isArray(value)) {
    return value.map(entry => JSON.stringify(dump(entry, resolver, nextStack))).sort();
  }

  const result = {};

  for (const key of Object.keys(value).sort()) {
    const entry = dump(value[key], resolver, nextStack);

    if (entry !== undefined) {
      result[key] = entry;
    }
  }

  return result;
}

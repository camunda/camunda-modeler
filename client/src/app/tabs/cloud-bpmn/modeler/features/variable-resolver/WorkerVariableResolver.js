/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { ZeebeVariableResolver } from '@bpmn-io/variable-resolver';

import {
  deserialize,
  indexById,
  isModdleElement,
  ref,
  selfAndAllFlowElements,
  serialize
} from './marshal';

/**
 * @typedef { {
 *   postMessage: (message: any) => void,
 *   addEventListener: (type: string, listener: (event: any) => void) => void,
 *   terminate?: () => void,
 *   start?: () => void
 * } } VariableResolverWorker
 *
 * @typedef { {
 *   createWorker?: () => VariableResolverWorker
 * } } WorkerVariableResolverConfig
 */

/**
 * A Camunda 8 variable resolver that resolves variables in a worker,
 * keeping the main thread free of FEEL parsing and analysis.
 *
 * Providers keep running on the main thread, with live model elements;
 * their results are sent to the worker. The worker resolves variables on a
 * copy of the model, results are mapped back to the live model elements.
 *
 * Requests are serialized and coalesced: while a resolution is in progress,
 * all further requests are answered by a single follow-up resolution of the
 * latest diagram state.
 *
 * Differences to `ZeebeVariableResolver`:
 *
 * - `variableResolver.parseVariables` fires in the worker, not on the main thread
 * - a provider supplied `scope` is resolved to the business object
 *
 * Falls back to resolving on the main thread if the worker cannot be used.
 *
 * @param {EventBus} eventBus
 * @param {BpmnJS} bpmnjs
 * @param {Injector} injector
 */
export default class WorkerVariableResolver extends ZeebeVariableResolver {

  constructor(eventBus, bpmnjs, injector) {
    super(eventBus, bpmnjs);

    /** @type {WorkerVariableResolverConfig} */
    const config = injector.get('config.variableResolver', false) || {};

    this._bpmnjs = bpmnjs;
    this._createWorker = config.createWorker || createWorker;

    this._worker = null;
    this._workerFailed = false;

    this._requests = new Map();
    this._nextRequestId = 0;

    this._inFlight = Promise.resolve();
    this._next = null;

    this._resolution = null;

    eventBus.on('diagram.destroy', () => {
      this._terminateWorker(new Error('diagram destroyed'));
    });
  }

  invalidateCache() {
    super.invalidateCache();

    this._resolution = null;
  }

  async computeRawVariables() {
    return (await this._getResolution()).raw;
  }

  async computeVariables() {
    return (await this._getResolution()).parsed;
  }

  /**
   * Resolve raw and parsed variables together, once per cache invalidation.
   *
   * @return {Promise<{ raw: Object, parsed: Object }>}
   */
  _getResolution() {

    if (!this._resolution) {
      this._resolution = this._resolveLatest();
    }

    return this._resolution;
  }

  /**
   * Resolve the latest diagram state, joining an already scheduled resolution.
   *
   * @return {Promise<{ raw: Object, parsed: Object }>}
   */
  _resolveLatest() {

    if (!this._next) {
      this._next = this._inFlight.then(() => {
        this._next = null;

        const resolution = this._resolve();

        this._inFlight = resolution.catch(() => {});

        return resolution;
      });
    }

    return this._next;
  }

  async _resolve() {

    const worker = this._getWorker();

    if (!worker) {
      return this._resolveLocally();
    }

    const bpmnjs = this._bpmnjs;
    const definitions = bpmnjs.getDefinitions();

    // snapshot model before providers get a chance to run
    const { xml } = await bpmnjs.get('moddle').toXML(definitions);

    const providers = this.providers.slice();
    const providerResults = await this._collectProviderResults(definitions, providers);

    let result;

    try {
      result = await this._request(worker, {
        type: 'resolve',
        xml,
        providers: providerResults
      });
    } catch (error) {
      if (!error.workerFailed) {
        throw error;
      }

      return this._resolveLocally();
    }

    // map back to the model as it is now, dropping removed elements
    const elementsById = indexById(bpmnjs.getDefinitions());

    return deserialize(result, {
      element: (id) => elementsById.get(id),
      provider: (token) => token === 'base' ? this._baseExtractor : providers[token]
    });
  }

  /**
   * Resolve on the main thread, as `ZeebeVariableResolver` does.
   */
  async _resolveLocally() {
    const raw = await super.computeRawVariables();
    const parsed = await super.computeVariables(raw);

    return { raw, parsed };
  }

  /**
   * Call providers for the elements the extractor visits.
   *
   * @return {Promise<Array<Object<string, Array<Object>>>>} results by element ID, per provider
   */
  async _collectProviderResults(definitions, providers) {

    const results = providers.map(() => ({}));

    const tasks = [];

    for (const rootElement of definitions.get('rootElements')) {
      for (const element of selfAndAllFlowElements(rootElement)) {

        if (!element.id) {
          continue;
        }

        providers.forEach((provider, index) => {
          tasks.push((async () => {
            const variables = await provider.getVariables(element);

            if (variables) {
              results[index][element.id] = serialize(variables, serializeElement);
            }
          })());
        });
      }
    }

    await Promise.all(tasks);

    return results;
  }

  _getWorker() {

    if (this._worker || this._workerFailed) {
      return this._worker;
    }

    try {
      const worker = this._worker = this._createWorker();

      worker.addEventListener('message', (event) => this._handleMessage(event.data));
      worker.addEventListener('error', (event) => this._failWorker(event.message || 'worker error'));
      worker.addEventListener('messageerror', () => this._failWorker('worker message error'));

      if (worker.start) {
        worker.start();
      }

      const packages = {};

      for (const pkg of this._bpmnjs.get('moddle').getPackages()) {
        packages[pkg.prefix] = pkg;
      }

      worker.postMessage({ type: 'init', packages });

      return worker;
    } catch (error) {
      this._failWorker(error.message);

      return null;
    }
  }

  _request(worker, message) {
    const id = this._nextRequestId++;

    return new Promise((resolve, reject) => {
      this._requests.set(id, { resolve, reject });

      worker.postMessage({ ...message, id });
    });
  }

  _handleMessage({ id, result, error }) {
    const request = this._requests.get(id);

    if (!request) {
      return;
    }

    this._requests.delete(id);

    if (error) {
      const resolutionError = new Error(error.message);
      resolutionError.stack = error.stack;

      request.reject(resolutionError);
    } else {
      request.resolve(result);
    }
  }

  _failWorker(reason) {
    console.warn(`[variable-resolver] resolving in main thread: ${ reason }`);

    this._workerFailed = true;

    const error = new Error(reason);
    error.workerFailed = true;

    this._terminateWorker(error);
  }

  _terminateWorker(error) {
    const worker = this._worker;

    this._worker = null;

    if (worker && worker.terminate) {
      worker.terminate();
    }

    for (const { reject } of this._requests.values()) {
      reject(error);
    }

    this._requests.clear();
  }
}

WorkerVariableResolver.$inject = [ 'eventBus', 'bpmnjs', 'injector' ];


// helpers //////////

function createWorker() {
  return new Worker(new URL('./variable-resolver.worker.js', import.meta.url));
}

function serializeElement(value) {

  if (isModdleElement(value)) {
    return ref(value.id || null);
  }

  // diagram element
  if (value.businessObject && value.id) {
    return ref(value.id);
  }
}

/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

/**
 * Talks to the lint worker (cf. `lint.worker.js`).
 *
 * The worker is started lazily and restarted after it crashed. Plug-in lint
 * rules are loaded into it on start, and linters are registered with it on
 * first use, so a restarted worker picks them up again transparently. A worker
 * that fails before it ever answered (e.g. it cannot be loaded) is not retried.
 */
export default class LintWorkerClient {

  /**
   * @param {() => Worker} createWorker
   * @param {Object} [options]
   * @param { { name: string, script: string }[] } [options.plugins=[]] plug-in lint rules scripts
   */
  constructor(createWorker, options = {}) {
    this._createWorker = createWorker;

    this._plugins = options.plugins || [];

    this._pluginErrorListeners = [];
    this._reportedPluginErrors = new Set();

    this._worker = null;
    this._registered = new Set();
    this._pending = new Map();
    this._nextId = 0;

    // whether the worker answered at least once
    this._alive = false;

    // whether the worker is unusable and must not be started again
    this._disabled = false;
  }

  /**
   * @return {boolean}
   */
  isDisabled() {
    return this._disabled;
  }

  /**
   * Listen to plug-in lint rules that failed to load. Each failure is
   * reported once, even if a restarted worker fails to load it again.
   *
   * @param { (error: { name: string, message: string }) => void } listener
   *
   * @return {() => void} unsubscribe
   */
  onPluginError(listener) {
    this._pluginErrorListeners.push(listener);

    return () => {
      this._pluginErrorListeners = this._pluginErrorListeners.filter(l => l !== listener);
    };
  }

  /**
   * Lint contents with the given linter.
   *
   * Rejects with an error flagged `workerFailed` if the worker itself
   * failed, e.g. it could not be started or crashed.
   *
   * @param {string} linterId
   * @param {Object} options serializable linter options
   * @param {string} contents
   *
   * @return {Promise<Array<Object>>}
   */
  lint(linterId, options, contents) {
    if (this._disabled) {
      return Promise.reject(workerFailed(new Error('lint worker disabled')));
    }

    let worker;

    try {
      worker = this._getWorker();
    } catch (error) {
      this._disabled = true;

      return Promise.reject(workerFailed(error));
    }

    if (!this._registered.has(linterId)) {
      worker.postMessage({ action: 'create', linterId, options });

      this._registered.add(linterId);
    }

    const id = this._nextId++;

    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });

      worker.postMessage({ action: 'lint', id, linterId, contents });
    });
  }

  /**
   * Release a linter and the memory it holds in the worker.
   *
   * @param {string} linterId
   */
  destroy(linterId) {
    if (!this._registered.has(linterId)) {
      return;
    }

    this._registered.delete(linterId);

    this._worker.postMessage({ action: 'destroy', linterId });
  }

  _getWorker() {
    if (this._worker) {
      return this._worker;
    }

    const worker = this._createWorker();

    worker.addEventListener('message', (event) => this._handleMessage(event.data));
    worker.addEventListener('error', (event) => this._handleError(event));

    this._worker = worker;
    this._registered = new Set();

    if (this._plugins.length) {
      worker.postMessage({ action: 'init', plugins: this._plugins });
    }

    return worker;
  }

  _handleMessage({ id, results, error, workerFailed: failed, pluginError }) {
    if (pluginError) {
      return this._handlePluginError(pluginError);
    }

    if (failed) {

      // the worker cannot lint at all, restarting it would not help
      this._disabled = true;

      return this._fail(error.message);
    }

    const pending = this._pending.get(id);

    if (!pending) {
      return;
    }

    this._pending.delete(id);

    this._alive = true;

    if (error) {
      pending.reject(Object.assign(new Error(error.message), { stack: error.stack }));
    } else {
      pending.resolve(results);
    }
  }

  _handlePluginError({ name, message }) {
    const key = `${ name }:${ message }`;

    if (this._reportedPluginErrors.has(key)) {
      return;
    }

    this._reportedPluginErrors.add(key);

    this._pluginErrorListeners.forEach(listener => listener({ name, message }));
  }

  _handleError(event) {
    if (event.preventDefault) {
      event.preventDefault();
    }

    if (!this._alive) {
      this._disabled = true;
    }

    this._fail(event.message);
  }

  /**
   * Terminate the worker and reject all pending lints.
   *
   * @param {string} [message]
   */
  _fail(message = 'lint worker failed') {
    const error = workerFailed(new Error(message));

    const pending = this._pending;

    this._pending = new Map();

    if (this._worker) {
      this._worker.terminate();
      this._worker = null;
    }

    pending.forEach(({ reject }) => reject(error));
  }
}

function workerFailed(error) {
  error.workerFailed = true;

  return error;
}

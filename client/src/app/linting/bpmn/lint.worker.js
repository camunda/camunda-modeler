/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import sanitizeReports from './sanitizeReports';

/**
 * Lints Camunda 8 BPMN diagrams off the main thread.
 *
 * Protocol (all messages are processed strictly in order):
 *
 *   { action: 'init', plugins } - load plug-in lint rules scripts ({ name, script }),
 *                                 replies { pluginError: { name, message } } per failed plug-in
 *   { action: 'create', linterId, options } - register a linter, built lazily
 *   { action: 'lint', id, linterId, contents } - lint XML, replies { id, results } or { id, error }
 *   { action: 'destroy', linterId } - drop a linter
 *
 * The linter implementation is loaded lazily so that this listener is always
 * in place: if loading fails, lint requests are answered with an error flagged
 * `workerFailed`, letting the main thread know that the worker cannot lint.
 */

const LINT_RULES_TYPE = 'lintRules.cloud-bpmn';

const linters = new Map();

// bpmnlint plug-ins ({ config, resolver }) registered by plug-in scripts
const lintPlugins = [];

// plug-in scripts must be local, i.e. share the worker's scheme and host
// (`file:///` in the app)
const LOCAL_ROOT = new URL('/', self.location.href).href;

let queue = Promise.resolve();

let linterModule;

self.addEventListener('message', (event) => {
  const message = event.data;

  // process sequentially so that results are delivered in request order
  queue = queue.then(() => handleMessage(message));
});

async function handleMessage(message) {
  const {
    action,
    id,
    linterId
  } = message;

  if (action === 'init') {
    loadPlugins(message.plugins);

    return;
  }

  if (action === 'create') {
    linters.set(linterId, { options: message.options });

    return;
  }

  if (action === 'destroy') {
    linters.delete(linterId);

    return;
  }

  if (action !== 'lint') {
    return;
  }

  let createCloudBpmnLinter;

  try {
    ({ default: createCloudBpmnLinter } = await loadLinterModule());
  } catch (error) {
    self.postMessage({
      id,
      error: serializeError(error),
      workerFailed: true
    });

    return;
  }

  try {
    const entry = linters.get(linterId);

    if (!entry) {
      throw new Error(`unknown linter <${ linterId }>`);
    }

    if (!entry.linter) {
      entry.linter = createCloudBpmnLinter({
        ...entry.options,
        plugins: lintPlugins
      });
    }

    const results = await entry.linter.lint(message.contents);

    self.postMessage({ id, results: sanitizeReports(results) });
  } catch (error) {
    self.postMessage({
      id,
      error: serializeError(error)
    });
  }
}

/**
 * Load plug-in lint rules scripts. These register their rules the way client
 * scripts do (cf. `camunda-modeler-plugin-helpers#registerClientPlugin`),
 * so `window.plugins` is provided while they load.
 *
 * Only local scripts are loaded. A plug-in that fails to load is reported
 * and skipped.
 *
 * @param { { name: string, script: string }[] } plugins
 */
function loadPlugins(plugins = []) {
  const hadWindow = 'window' in self;

  if (!hadWindow) {
    self.window = self;
  }

  self.plugins = self.plugins || [];

  try {
    plugins.forEach(({ name, script }) => {
      const count = self.plugins.length;

      try {
        const url = new URL(script, self.location.href).href;

        if (!url.startsWith(LOCAL_ROOT)) {
          throw new Error(`refusing to load non-local script <${ script }>`);
        }

        self.importScripts(url);
      } catch (error) {

        // drop what a partially executed script registered
        self.plugins.length = count;

        self.postMessage({
          pluginError: {
            name,
            message: error.message
          }
        });

        return;
      }

      self.plugins.slice(count).forEach(({ type, plugin }) => {
        if (type === LINT_RULES_TYPE) {
          lintPlugins.push(plugin);
        }
      });
    });
  } finally {
    if (!hadWindow) {
      delete self.window;
    }
  }
}

function loadLinterModule() {
  if (!linterModule) {
    linterModule = import('./createCloudBpmnLinter');
  }

  return linterModule;
}

function serializeError(error) {
  return {
    message: error.message,
    stack: error.stack
  };
}

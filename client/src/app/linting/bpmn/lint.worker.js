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
 *   { action: 'create', linterId, options } - register a linter, built lazily
 *   { action: 'lint', id, linterId, contents } - lint XML, replies { id, results } or { id, error }
 *   { action: 'destroy', linterId } - drop a linter
 *
 * The linter implementation is loaded lazily so that this listener is always
 * in place: if loading fails, lint requests are answered with an error flagged
 * `workerFailed`, letting the main thread fall back to linting in-process.
 */

const linters = new Map();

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
      entry.linter = createCloudBpmnLinter(entry.options);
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

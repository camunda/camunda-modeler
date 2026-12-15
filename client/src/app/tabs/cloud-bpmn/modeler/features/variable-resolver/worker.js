/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { BpmnModdle } from 'bpmn-moddle';

import EventBus from 'diagram-js/lib/core/EventBus';

import { ZeebeVariableResolver } from '@bpmn-io/variable-resolver';

import {
  deserialize,
  isModdleElement,
  providerRef,
  ref,
  serialize
} from './marshal';

/**
 * @typedef { {
 *   postMessage: (message: any) => void,
 *   addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void,
 *   start?: () => void
 * } } MessageTarget
 */

/**
 * Handle variable resolution requests sent by `WorkerVariableResolver`.
 *
 * @param {MessageTarget} scope worker global scope or message port
 */
export function installVariableResolverWorker(scope) {

  let moddle;

  scope.addEventListener('message', async (event) => {
    const message = event.data;

    if (message.type === 'init') {
      moddle = new BpmnModdle(message.packages);

      return;
    }

    if (message.type !== 'resolve') {
      return;
    }

    const { id } = message;

    try {
      if (!moddle) {
        throw new Error('worker not initialized');
      }

      const result = await resolveVariables(moddle, message);

      scope.postMessage({ id, result });
    } catch (error) {
      scope.postMessage({
        id,
        error: {
          message: error.message,
          stack: error.stack
        }
      });
    }
  });

  if (scope.start) {
    scope.start();
  }
}

/**
 * Resolve variables for the given diagram, replaying provider results
 * collected on the main thread.
 *
 * @param {BpmnModdle} moddle
 * @param {Object} options
 * @param {string} options.xml
 * @param {Array<Object<string, Array<Object>>>} options.providers provider results by element ID
 *
 * @return {Promise<{ raw: Object, parsed: Object }>} serialized variables
 */
export async function resolveVariables(moddle, { xml, providers }) {

  const {
    rootElement: definitions,
    elementsById
  } = await moddle.fromXML(xml, 'bpmn:Definitions');

  const resolvers = {
    element: (id) => elementsById[id],
    provider: () => undefined
  };

  const resolver = new ZeebeVariableResolver(new EventBus(), {
    getDefinitions: () => definitions
  });

  const replayProviders = providers.map((results) => {
    return {
      getVariables(element) {
        const variables = results[element.id];

        // called once per element and resolution
        return variables && deserialize(variables, resolvers);
      }
    };
  });

  replayProviders.forEach(provider => resolver.registerProvider(provider));

  const raw = await resolver.getRawVariables();
  const parsed = await resolver.getVariables();

  // serialize together so objects shared between both stay shared
  return serialize({ raw, parsed }, (value) => {

    if (isModdleElement(value)) {
      return ref(value.id || null);
    }

    if (value === resolver._baseExtractor) {
      return providerRef('base');
    }

    const index = replayProviders.indexOf(value);

    if (index !== -1) {
      return providerRef(index);
    }
  });
}

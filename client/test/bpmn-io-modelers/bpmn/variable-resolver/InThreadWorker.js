/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { installVariableResolverWorker } from '../../../../src/app/tabs/cloud-bpmn/modeler/features/variable-resolver/worker';

/**
 * Create a variable resolver worker running in the current thread,
 * communicating through a `MessageChannel` (structured clone).
 */
export function createInThreadWorker() {
  const { port1, port2 } = new MessageChannel();

  installVariableResolverWorker(port2);

  return {
    postMessage: (message) => port1.postMessage(message),
    addEventListener: (type, listener) => port1.addEventListener(type, listener),
    start: () => port1.start(),
    terminate: () => {
      port1.close();
      port2.close();
    }
  };
}

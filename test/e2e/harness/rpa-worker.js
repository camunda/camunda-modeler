/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

'use strict';

const http = require('http');

/**
 * Start a fake RPA worker that answers the connection check
 * (`GET api/authentication`) the way a real worker does:
 *
 * - RPA worker >= 1.3.3: 204 for the configured API token, 401 otherwise
 * - RPA worker < 1.3.3 (`outdated: true`): 404, as it lacks the endpoint
 *
 * @param {Object} [options]
 * @param {string} [options.apiToken] the API token the worker accepts
 * @param {boolean} [options.outdated] whether to act as a worker < 1.3.3
 *
 * @return {Promise<{ baseUrl: string, close: () => Promise<void> }>}
 */
async function startFakeRpaWorker({ apiToken, outdated = false } = {}) {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    if (outdated || req.url !== '/api/authentication') {
      res.writeHead(404);
      return res.end();
    }

    const authenticated = apiToken && req.headers.authorization === `Bearer ${ apiToken }`;

    res.writeHead(authenticated ? 204 : 401);
    res.end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${ port }/`,
    close: () => new Promise(resolve => {
      server.closeAllConnections();
      server.close(() => resolve());
    })
  };
}

/**
 * @return {Promise<string>} the base URL of a worker that is not running
 */
async function stoppedRpaWorkerUrl() {
  const worker = await startFakeRpaWorker();

  await worker.close();

  return worker.baseUrl;
}

module.exports = {
  startFakeRpaWorker,
  stoppedRpaWorkerUrl
};

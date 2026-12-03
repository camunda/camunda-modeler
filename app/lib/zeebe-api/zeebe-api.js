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

const createLog = require('../log');
const CamundaClientFactory = require('./camunda-client-factory');
const { sanitizeConfigWithEndpoint } = require('./utils');


const ERROR_REASONS = {
  UNKNOWN: 'UNKNOWN',
  CONTACT_POINT_UNAVAILABLE: 'CONTACT_POINT_UNAVAILABLE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  CLUSTER_UNAVAILABLE: 'CLUSTER_UNAVAILABLE',
  CLUSTER_TEMPORARILY_UNAVAILABLE: 'CLUSTER_TEMPORARILY_UNAVAILABLE',
  FORBIDDEN: 'FORBIDDEN',
  OAUTH_URL: 'OAUTH_URL',
  INVALID_CLIENT_ID: 'INVALID_CLIENT_ID',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS'
};

// system-level network error codes, raised e.g. by REST calls against an
// unreachable endpoint
const NETWORK_ERROR_CODES = [ 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH' ];

// HTTP status codes a proxy/ingress returns when the cluster behind it is
// unreachable, paused or scaled to zero
const UNAVAILABLE_HTTP_STATUSES = [ 502, 503, 504 ];

const {
  AUTH_TYPES,
  ENDPOINT_TYPES
} = require('./constants');

/**
 * @typedef {typeof import('@camunda8/sdk').Camunda8} Camunda8Constructor
 * @typedef {import("./endpoints").ClusterVariable} ClusterVariable
 */

/**
 * Camunda 8 REST calls through the SDK that `app/lib/c8ctl` does not serve
 * yet: authorizations, cluster variables and secrets.
 */
class ZeebeAPI {

  /**
   * @param { {
   *   readFile: (path: string, options?: { encoding: boolean }) => { contents: string },
   * } } fs
   * @param {Camunda8Constructor} Camunda8
   * @param {any} flags
   * @param {any} [log]
   */
  constructor(fs, Camunda8, flags, log = createLog('app:zeebe-api')) {
    this._fs = fs;

    /**
     * @type { Camunda8Constructor }
     */
    this._Camunda8 = Camunda8;
    this._flags = flags;
    this._log = log;

    /** @type {CamundaClientFactory} */
    this._camundaClients = new CamundaClientFactory(fs, Camunda8, flags, log);
  }

  /**
   * @param {import("./endpoints").Endpoint} endpoint
   */
  _getClients(endpoint) {
    return this._camundaClients.getSupportedCamundaClients(endpoint);
  }

  /**
   * Get the authenticated user's authorizations for a resource type. Requires
   * Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, resourceType: string, page?: object }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async getAuthorizations(config) {
    const {
      endpoint,
      resourceType,
      page
    } = config;

    this._log.debug('get authorizations', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'authentication/me/authorizations/search',
        body: {
          filter: {
            resourceType
          },
          ...(page ? { page } : {})
        }
      });

      this._log.debug('get authorizations succeeded', {
        permissionTypes: (response.items || []).flatMap(item => item.permissionTypes || [])
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('get authorizations failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search cluster variables. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, filter: object, page?: object }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string, status?: number }>}
   */
  async searchClusterVariables(config) {
    const {
      endpoint,
      filter,
      page
    } = config;

    this._log.debug('search cluster variables', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'cluster-variables/search',
        body: {
          filter,
          ...(page ? { page } : {})
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search cluster variables failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint),
        status: getResponseStatus(err)
      };
    }
  }

  /**
   * Get a single global cluster variable by name, including its value. Requires
   * Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, name: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async getClusterVariable(config) {
    const {
      endpoint,
      name
    } = config;

    this._log.debug('get cluster variable', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'GET',
        urlPath: `cluster-variables/global/${ encodeURIComponent(name) }`
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('get cluster variable failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Create a global cluster variable. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, variable: ClusterVariable }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async createClusterVariable(config) {
    const {
      endpoint,
      variable
    } = config;

    this._log.debug('create cluster variable', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'cluster-variables/global',
        body: variable
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('create cluster variable failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Update a global cluster variable by name. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, name: string, variable: Omit<ClusterVariable, "name"> }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async updateClusterVariable(config) {
    const {
      endpoint,
      name,
      variable
    } = config;

    this._log.debug('update cluster variable', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'PUT',
        urlPath: `cluster-variables/global/${ encodeURIComponent(name) }`,
        body: variable
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('update cluster variable failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * List the names of the secrets available on the cluster. Requires Camunda
   * REST client. Returns names only — secret values are never fetched.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string, status?: number }>}
   */
  async listSecrets(config) {
    const {
      endpoint
    } = config;

    this._log.debug('list secrets', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'secrets/list',
        body: {}
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('list secrets failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint),
        status: getResponseStatus(err)
      };
    }
  }

}

module.exports = ZeebeAPI;


// helpers //////////

/**
 * Checks whether the error indicates a connection-level network failure, i.e.
 * the endpoint could not be reached at all.
 *
 * @param {Error} error
 *
 * @returns {boolean}
 */
function isNetworkError(error) {
  return NETWORK_ERROR_CODES.some(code =>
    error.code === code || (error.message || '').includes(code)
  );
}

/**
 * @param {string} message
 *
 * @returns {number|undefined}
 */
function getRestStatusCode(message) {
  if (message.includes('503 (Service Temporarily Unavailable)')) {
    return 503;
  }
}

function getErrorReason(error, endpoint) {
  const {
    message,
    httpStatus = message && getRestStatusCode(message)
  } = error;

  const {
    type,
    authType = AUTH_TYPES.NONE
  } = endpoint;

  // (1) handle errors
  if (isNetworkError(error)) {
    return type === ENDPOINT_TYPES.CAMUNDA_CLOUD
      ? ERROR_REASONS.CLUSTER_UNAVAILABLE
      : ERROR_REASONS.CONTACT_POINT_UNAVAILABLE;
  }

  // (1a) a proxy/ingress answered, but the instance behind it is
  // unavailable, e.g. paused or still starting up
  if (httpStatus === 503 || UNAVAILABLE_HTTP_STATUSES.includes(getResponseStatus(error))) {
    return ERROR_REASONS.CLUSTER_TEMPORARILY_UNAVAILABLE;
  }

  // (2) handle <unknown>
  if (!message) {
    return ERROR_REASONS.UNKNOWN;
  }

  // (3) handle <not found>
  if (message.includes('ENOTFOUND') || message.includes('Not Found')) {
    if (authType === AUTH_TYPES.OAUTH) {
      return ERROR_REASONS.OAUTH_URL;
    } else if (type === ENDPOINT_TYPES.CAMUNDA_CLOUD) {
      return ERROR_REASONS.INVALID_CLIENT_ID;
    }

    return ERROR_REASONS.CONTACT_POINT_UNAVAILABLE;
  }

  // (4) handle other error messages
  if (message.includes('Unauthorized')) {
    return (type === ENDPOINT_TYPES.CAMUNDA_CLOUD
      ? ERROR_REASONS.INVALID_CREDENTIALS
      : ERROR_REASONS.UNAUTHORIZED
    );
  }

  if (message.includes('Forbidden')) {
    return ERROR_REASONS.FORBIDDEN;
  }

  if (message.includes('Unsupported protocol') && authType === AUTH_TYPES.OAUTH) {
    return ERROR_REASONS.OAUTH_URL;
  }

  return ERROR_REASONS.UNKNOWN;
}


// HTTP status code of a failed Camunda REST call, if the request reached the
// server (undefined for connection-level failures).
function getResponseStatus(error) {
  if (!error) {
    return undefined;
  }

  return error.statusCode || (error.response && error.response.statusCode);
}


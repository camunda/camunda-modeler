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
 * @typedef {import('@camunda8/sdk/dist/zeebe/lib/deployResource').Resource} ZeebeResource
 */

/**
 * @typedef {import('@camunda8/sdk/dist/zeebe/types').DeployResourceResponse} GrpcDeployResourceResponse
 */

/**
 * @typedef CamundaResource
 * @property {string} content
 * @property {string} name
 */

'use strict';

const path = require('path');
const { pick } = require('min-dash');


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
  UNSUPPORTED_ENGINE: 'UNSUPPORTED_ENGINE',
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
  ENDPOINT_TYPES,
  RESOURCE_TYPES
} = require('./constants');

/**
 * @typedef {Object} DeploymentConfig
 * @property {import("./endpoints").Endpoint} endpoint
 */

/**
 * @typedef {Object} StartInstanceConfig
 * @property {import("./endpoints").Endpoint} endpoint
 * @property {string} processId
 * @property {Array} [startInstructions]
 * @property {Array} [runtimeInstructions]
 * @property {Object} [variables]
 * @property {string} [businessId]
 */

/**
 * @typedef {typeof import('@camunda8/sdk').Camunda8} Camunda8Constructor
 * @typedef {import('@camunda8/sdk/dist/zeebe').ZeebeGrpcClient} ZeebeGrpcClient
 * @typedef {import("./endpoints").ClusterVariable} ClusterVariable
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
   * Check connection with given endpoint.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint }} config
   *
   * @returns {Promise<{ success: boolean, reason?: string }>}
   */
  async checkConnection(config) {
    this._log.debug('check connection', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    return this.getGatewayVersion(config);
  }

  /**
   * @param {import("./endpoints").Endpoint} endpoint
   */
  _getClients(endpoint) {
    return this._camundaClients.getSupportedCamundaClients(endpoint);
  }

  /**
   * Deploy resources with given configuration.
   *
   * @param {DeploymentConfig} config
   *
   * @returns {Promise<{ success: boolean, response: GrpcDeployResourceResponse | { message: string, code?: any, details?: any }}>}
   */
  async deploy(config) {
    const {
      endpoint,
      resourceConfigs
    } = config;

    this._log.debug('deploy', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const {
        zeebeGrpcClient,
        camundaRestClient
      } = await this._getClients(endpoint);

      if (zeebeGrpcClient) {

        /** @type {Array<ZeebeResource>} */
        const resources = this._getZeebeResources(resourceConfigs);

        let response;

        if (resources.length > 1) {
          this._log.debug('deploying resources', resources);

          response = await zeebeGrpcClient.deployResources(resources);
        } else {
          this._log.debug('deploying resource', resources[0]);

          response = await zeebeGrpcClient.deployResource(resources[0]);
        }

        return {
          success: true,
          response: response
        };
      }

      if (camundaRestClient) {
        const resources = this._getCamundaResources(resourceConfigs);

        let response = await camundaRestClient.deployResources(resources);

        // mapping response to be compatible with grpcResponse
        return {
          success: true,
          response: {
            ...response,
            key: response.deploymentKey,
            deployments: response.deployments.map(deployment=>{
              if (deployment.processDefinition) {
                return {
                  ...deployment,
                  process: {
                    ...deployment.processDefinition,
                    bpmnProcessId: deployment.processDefinition.processDefinitionId,
                    version: deployment.processDefinition.processDefinitionVersion
                  }
                };
              }
              if (deployment.decisionDefinition) {
                return {
                  ...deployment,
                  decision: {
                    ...deployment.decisionDefinition,
                    decisionId: deployment.decisionDefinition.decisionDefinitionId,
                    dmnDecisionId: deployment.decisionDefinition.decisionDefinitionId,
                    dmnDecisionName: deployment.decisionDefinition.name,
                    dmnDecisionRequirementsId: deployment.decisionDefinition.decisionRequirementsId,
                    decisionKey: deployment.decisionDefinition.decisionDefinitionKey,
                  }
                };
              }
              if (deployment.decisionRequirements) {
                return {
                  ...deployment,
                  decisionRequirements: {
                    ...deployment.decisionRequirements,
                    dmnDecisionRequirementsId: deployment.decisionRequirements.decisionRequirementsId,
                    dmnDecisionRequirementsName: deployment.decisionRequirements.decisionRequirementsName
                  }
                };
              }
              return deployment;
            })
          }
        };
      }
      return {
        success: false,
        response: {
          message: 'No client available for deployment'
        }
      };
    } catch (err) {
      this._log.error('deploy failed', sanitizeConfigWithEndpoint(config), err);

      return {
        success: false,
        response: asSerializedError(err)
      };
    }
  }

  /**
   * Start instance of process with given process ID and configuration.
   *
   * @param {StartInstanceConfig} config
   *
   * @returns {Promise<{ success: boolean, response: object }>}
   */
  async startInstance(config) {
    const {
      endpoint,
      variables,
      processDefinitionKey,
      processId,
      startInstructions,
      runtimeInstructions,
      businessId
    } = config;

    this._log.debug('start instance', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const {
        zeebeGrpcClient,
        camundaRestClient
      } = await this._getClients(endpoint);

      if (zeebeGrpcClient) {

        if (runtimeInstructions) {
          return {
            success: false,
            response: 'Runtime instructions are not supported with gRPC client'
          };
        }

        const response = await zeebeGrpcClient.createProcessInstance({
          bpmnProcessId: processId,
          variables,
          startInstructions,
          businessId,
        });

        return {
          success: true,
          response: response
        };
      }

      if (camundaRestClient) {

        const requestBody = {
          variables,
          startInstructions,
          runtimeInstructions,
          businessId
        };

        if (processDefinitionKey) {
          requestBody.processDefinitionKey = processDefinitionKey;
        } else {
          requestBody.processDefinitionId = processId;
        }

        const response = await camundaRestClient.createProcessInstance(requestBody);

        return {
          success: true,
          response: response
        };
      }
    } catch (err) {
      this._log.error('start instance failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        response: asSerializedError(err)
      };
    }
  }

  /**
   * Get gateway version of given broker/cluster endpoint.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, response?.gatewayVersion: string }>}
   */
  async getGatewayVersion(config) {
    const {
      endpoint
    } = config;

    this._log.debug('fetch gateway version', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const {
        zeebeGrpcClient,
        camundaRestClient
      } = await this._getClients(endpoint);

      if (zeebeGrpcClient) {
        const topologyResponse = await zeebeGrpcClient.topology();

        return {
          success: true,
          response: {
            protocol: 'grpc',
            gatewayVersion: topologyResponse.gatewayVersion
          }
        };
      }

      if (camundaRestClient) {
        const topologyResponse = await camundaRestClient.getTopology();

        return {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: topologyResponse.gatewayVersion
          }
        };
      }

      return { success: false };
    } catch (err) {
      this._log.error('fetch gateway version failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search process instances, either by their own key or by the key of their
   * parent. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey?: string, parentProcessInstanceKey?: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchProcessInstances(config) {
    const {
      endpoint,
      processInstanceKey,
      parentProcessInstanceKey
    } = config;

    this._log.debug('search process instances', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.searchProcessInstances({
        filter: {
          processInstanceKey,
          parentProcessInstanceKey
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search process instances failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search variables. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchVariables(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search variables', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'variables/search',
        body: {
          filter: {
            processInstanceKey
          },
        },
        queryParams: {
          truncateValues: false
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search variables failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search element instances. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchElementInstances(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search element instances', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.searchElementInstances({
        filter: {
          processInstanceKey
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search element instances failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search incidents related to a process instance, including incidents of the
   * process instances it called. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchIncidents(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search incidents', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: `process-instances/${processInstanceKey}/incidents/search`,
        body: {}
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search incidents failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search jobs. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchJobs(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search jobs', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        urlPath: 'jobs/search',
        method: 'POST',
        body: {
          filter: {
            processInstanceKey
          }
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search jobs failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search message subscriptions. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchMessageSubscriptions(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search message subscriptions', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        urlPath: 'message-subscriptions/search',
        method: 'POST',
        body: {
          filter: {
            processInstanceKey
          }
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search message subscriptions failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Search user tasks. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, processInstanceKey: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async searchUserTasks(config) {
    const {
      endpoint,
      processInstanceKey
    } = config;

    this._log.debug('search user tasks', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        urlPath: 'user-tasks/search',
        method: 'POST',
        body: {
          filter: {
            processInstanceKey
          }
        }
      });

      return {
        success: true,
        response: response
      };
    } catch (err) {
      this._log.error('search user tasks failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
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
   * Evaluate a FEEL expression. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, expression: string, variables: object }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string }>}
   */
  async evaluateExpression(config) {
    const {
      endpoint,
      expression,
      variables
    } = config;

    this._log.debug('evaluate expression', {
      parameters: sanitizeConfigWithEndpoint(config)
    });

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'expression/evaluation',
        body: {
          expression,
          variables
        }
      });

      return {
        success: true,
        response
      };
    } catch (err) {
      this._log.error('evaluate expression failed', {
        parameters: sanitizeConfigWithEndpoint(config)
      }, err);

      return {
        success: false,
        reason: getErrorReason(err, endpoint)
      };
    }
  }

  /**
   * Send a probe to the cluster's probe workers. Requires Camunda REST client.
   *
   * @param {{ endpoint: import("./endpoints").Endpoint, probeId: string, input: string }} config
   *
   * @returns {Promise<{ success: boolean, response?: object, reason?: string, status?: number }>}
   */
  async createProbe(config) {
    const {
      endpoint,
      probeId,
      input
    } = config;

    try {
      const { camundaRestClient } = await this._getClients(endpoint);

      if (!camundaRestClient) {
        throw new Error('Camunda REST client is not available');
      }

      const response = await camundaRestClient.callApiEndpoint({
        method: 'POST',
        urlPath: 'probes',
        body: { probeId, input }
      });

      return {
        success: true,
        response
      };
    } catch (err) {
      const status = getResponseStatus(err);

      // do not log the request or the answer: they may reveal secrets
      this._log.error('create probe failed', { status });

      return {
        success: false,
        reason: getErrorReason(err, endpoint),
        status,
        response: parseJSON(err.response?.body)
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

  /**
   * Get resources based on the provided configs
   *
   * @param {Array<{ path: string, type?: 'bpmn'|'dmn'|'form' | 'rpa' }>} resourceConfigs
   *
   * @returns {Array<ZeebeResource>}
   */
  _getZeebeResources(resourceConfigs) {
    return resourceConfigs.map(resourceConfig => {
      const { contents } = this._fs.readFile(resourceConfig.path, { encoding: false });

      const extension = `.${ resourceConfig.type }`;

      const name = `${ path.basename(resourceConfig.path, path.extname(resourceConfig.path)) }${ extension }`;

      const resource = {
        name
      };

      if (resourceConfig.type === RESOURCE_TYPES.BPMN) {
        resource.process = contents;
      } else if (resourceConfig.type === RESOURCE_TYPES.DMN) {
        resource.decision = contents;
      } else if (resourceConfig.type === RESOURCE_TYPES.FORM) {
        resource.form = contents;
      } else {

        // fall back to form
        // cf.https://github.com/camunda/camunda-8-js-sdk/blob/e38ea13c2f8285816ade0ff1e4b4e62fbee4a4ba/src/zeebe/lib/deployResource.ts#L54
        resource.form = contents;
      }

      return resource;
    });
  }

  /**
   * Get resources based on the provided configs
   *
   * @param {Array<{ path: string, type?: 'bpmn'|'dmn'|'form' | 'rpa' }>} resourceConfigs
   *
   * @returns {Array<CamundaResource>}
   */
  _getCamundaResources(resourceConfigs) {

    return resourceConfigs.map(resourceConfig => {
      const { contents } = this._fs.readFile(resourceConfig.path, { encoding: false });

      const extension = `.${ resourceConfig.type }`;

      const name = `${ path.basename(resourceConfig.path, path.extname(resourceConfig.path)) }${ extension }`;

      return {
        content: contents,
        name: name
      };
    });
  }
}

module.exports = ZeebeAPI;


// helpers //////////

/**
 * @param {string} message
 *
 * @returns {number|undefined}
 */
function getGrpcErrorCode(message) {

  if (message.includes('13 INTERNAL:')) {
    return 13;
  }

  if (message.includes('14 UNAVAILABLE:')) {
    return 14;
  }
}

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
    code = message && getGrpcErrorCode(message),
    httpStatus = message && getRestStatusCode(message)
  } = error;

  const {
    type,
    authType = AUTH_TYPES.NONE
  } = endpoint;

  // (1) handle errors
  if (code === 14 || code === 13 || isNetworkError(error)) {
    return type === ENDPOINT_TYPES.CAMUNDA_CLOUD
      ? ERROR_REASONS.CLUSTER_UNAVAILABLE
      : ERROR_REASONS.CONTACT_POINT_UNAVAILABLE;
  } else if (code === 12) {
    return ERROR_REASONS.UNSUPPORTED_ENGINE;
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


function asSerializedError(error) {
  return pick(error, [ 'message', 'code', 'details', 'detail' ]);
}

// HTTP status code of a failed Camunda REST call, if the request reached the
// server (undefined for connection-level failures).
function getResponseStatus(error) {
  if (!error) {
    return undefined;
  }

  return error.statusCode || (error.response && error.response.statusCode);
}


/**
 * @param {unknown} body
 *
 * @return {object|undefined} the parsed body, unless it is not JSON
 */
function parseJSON(body) {
  if (typeof body !== 'string') {
    return body || undefined;
  }

  try {
    return JSON.parse(body);
  } catch (err) {
    return undefined;
  }
}

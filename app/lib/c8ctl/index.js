/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const fs = require('fs');
const tls = require('tls');

const log = require('../log')('app:c8ctl');

const getSystemCertificates = require('../zeebe-api/get-system-certificates');
const { isGrpcSaasUrl } = require('../zeebe-api/utils');

const TARGET_TYPES = {
  CAMUNDA_CLOUD: 'camundaCloud',
  SELF_HOSTED: 'selfHosted'
};

const AUTH_TYPES = {
  BASIC: 'basic',
  NONE: 'none',
  OAUTH: 'oauth'
};

const SAAS_OAUTH_URL = 'https://login.cloud.camunda.io/oauth/token';

/**
 * The default gRPC port of a Camunda 8 gateway.
 */
const GRPC_PORT = '26500';

/**
 * Statuses a gateway or ingress answers with while the cluster is paused or
 * starting.
 */
const UNAVAILABLE_HTTP_STATUSES = [ 502, 503, 504 ];

/**
 * Hosts never reached through a proxy: a local Camunda 8 Run stays
 * reachable when `HTTP(S)_PROXY` is set without `NO_PROXY`.
 */
const LOCAL_HOSTS = [ 'localhost', '127.0.0.1', '[::1]' ];

/**
 * The reasons reported for failed calls; the renderer shows a message per
 * reason.
 */
const ERROR_REASONS = {
  UNKNOWN: 'UNKNOWN',
  CONTACT_POINT_UNAVAILABLE: 'CONTACT_POINT_UNAVAILABLE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  CLUSTER_UNAVAILABLE: 'CLUSTER_UNAVAILABLE',
  CLUSTER_TEMPORARILY_UNAVAILABLE: 'CLUSTER_TEMPORARILY_UNAVAILABLE',
  FORBIDDEN: 'FORBIDDEN',
  OAUTH_URL: 'OAUTH_URL',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  GRPC_URL: 'GRPC_URL',
  NO_REST_API: 'NO_REST_API'
};

/**
 * The only module that imports c8ctl. It turns Modeler endpoints into c8ctl
 * targets, passes the Modeler's context (data dir, certificates), and maps
 * c8ctl results and errors to the shapes the renderer reads.
 *
 * c8ctl talks to the REST API only.
 */
class C8ctl {

  /**
   * @param {object} options
   * @param {string} options.modelerDir - the Modeler user data directory
   * @param {{ get(name: string): unknown }} [options.flags]
   * @param {Function} [options.fetch] - fetch for cluster requests; default:
   *   one that trusts the Modeler's certificates
   * @param {Function} [options.loadApi] - loads `@camunda8/cli/internal`
   */
  constructor({
    modelerDir,
    flags = { get: () => undefined },
    fetch,
    loadApi = () => require('@camunda8/cli/internal')
  }) {
    this._modelerDir = modelerDir;
    this._flags = flags;
    this._loadApi = loadApi;
    this._api = null;
    this._client = null;
    this._fetch = fetch || null;
  }

  _getApi() {
    if (!this._api) {
      this._api = this._loadApi();
    }

    return this._api;
  }

  /**
   * The target of a call: one cluster client, kept until the endpoint
   * settings change. Calls through one client share its OAuth token; a new
   * client per call would request a token every time.
   */
  async _getTarget(endpoint) {
    if (!this._client || !isEndpointEqual(endpoint, this._client.endpoint)) {
      const client = this._createClient(endpoint);

      this._client = { endpoint: { ...endpoint }, client };

      // retry on the next call, e.g. after an invalid configuration
      client.catch(() => {
        if (this._client && this._client.client === client) {
          this._client = null;
        }
      });
    }

    return { client: await this._client.client };
  }

  async _createClient(endpoint) {
    const { client } = await this._getApi().createClusterClient({
      target: await this._toTarget(endpoint)
    }, await this._context());

    return client;
  }

  /**
   * A stored connection targets its c8ctl profile: the profile has the
   * secret the renderer never holds, and settings the Modeler doesn't show,
   * e.g. headers. An endpoint with an entered secret, or with settings that
   * differ from the profile (a draft being checked), targets the cluster.
   */
  async _toTarget(endpoint) {
    if (!endpoint.id || hasSecret(endpoint)) {
      return toTarget(endpoint);
    }

    const profile = (await this.listProfiles()).find(({ id }) => id === endpoint.id);

    return profile && isProfileEndpoint(profile, endpoint)
      ? { profile: profile.name }
      : toTarget(endpoint);
  }

  /**
   * Drop the cached client, e.g. after the stored secret of a profile changed.
   */
  resetClient() {
    this._client = null;
  }

  /**
   * The c8ctl profiles, without the Modeler connections c8ctl also lists.
   * Secrets are never returned, only whether one is stored.
   */
  async listProfiles() {
    const { items } = await this._getApi().listProfiles({}, this._profileContext());

    return items.filter(({ source }) => source === 'c8ctl');
  }

  addProfile(profile) {
    return this._getApi().addProfile({ profile }, this._profileContext());
  }

  updateProfile(name, profile) {
    return this._getApi().updateProfile({ name, profile }, this._profileContext());
  }

  removeProfile(name) {
    return this._getApi().removeProfile({ name }, this._profileContext());
  }

  _profileContext() {
    return { modelerDir: this._modelerDir };
  }

  async deploy({ endpoint, resourceConfigs }) {
    const api = this._getApi();

    const paths = resourceConfigs.map(({ path }) => path);

    try {
      const result = await api.deploy({
        target: await this._getTarget(endpoint),
        paths,
        tenantId: endpoint.tenantId || undefined
      }, await this._context(), {

        // the Modeler selected these files already; `.c8ignore` must not drop
        // a file the user deploys on its own
        plan: paths.map(path => ({ kind: 'file', path, inDescriptorProject: true }))
      });

      return {
        success: true,
        response: toDeployResponse(result)
      };
    } catch (error) {
      return this._failure('deploy', error, { response: toErrorResponse(error) });
    }
  }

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

    try {
      const response = await this._getApi().createProcessInstance({
        target: await this._getTarget(endpoint),
        tenantId: endpoint.tenantId || undefined,
        ...(processDefinitionKey
          ? { processDefinitionKey }
          : { processDefinitionId: processId }),
        variables,
        startInstructions,
        runtimeInstructions,
        businessId
      }, await this._context());

      return { success: true, response };
    } catch (error) {
      return this._failure('start instance', error, { response: toErrorResponse(error) });
    }
  }

  /**
   * `zeebe:checkConnection` and `zeebe:getGatewayVersion`.
   */
  async getGatewayVersion({ endpoint }) {
    try {
      const topology = await this._getApi().getTopology({
        target: await this._getTarget(endpoint)
      }, await this._context());

      return {
        success: true,
        response: {
          gatewayVersion: topology.gatewayVersion
        }
      };
    } catch (error) {
      return this._failure('get gateway version', error, {
        reason: isNoRestApi(error, endpoint)
          ? ERROR_REASONS.NO_REST_API
          : toErrorReason(error, endpoint)
      });
    }
  }

  searchProcessInstances({ endpoint, processInstanceKey, parentProcessInstanceKey }) {
    return this._search('searchProcessInstances', endpoint, {
      key: processInstanceKey,
      parentProcessInstanceKey
    });
  }

  searchVariables({ endpoint, processInstanceKey }) {
    return this._search('searchVariables', endpoint, {
      processInstanceKey,
      fullValue: true
    });
  }

  searchJobs({ endpoint, processInstanceKey }) {
    return this._search('searchJobs', endpoint, { processInstanceKey });
  }

  searchUserTasks({ endpoint, processInstanceKey }) {
    return this._search('searchUserTasks', endpoint, { processInstanceKey });
  }

  searchElementInstances({ endpoint, processInstanceKey }) {
    return this._search('searchElementInstances', endpoint, { processInstanceKey });
  }

  searchMessageSubscriptions({ endpoint, processInstanceKey }) {
    return this._search('searchMessageSubscriptions', endpoint, { processInstanceKey });
  }

  /**
   * Incidents of the process instance and of the instances it called.
   */
  searchIncidents({ endpoint, processInstanceKey }) {
    return this._search('searchIncidents', endpoint, {
      processInstanceKey,
      includeCalled: true
    });
  }

  async evaluateExpression({ endpoint, expression, variables }) {
    try {
      const response = await this._getApi().evaluateExpression({
        target: await this._getTarget(endpoint),
        expression,
        variables
      }, await this._context());

      return { success: true, response };
    } catch (error) {
      return this._failure('evaluate expression', error, {
        reason: toErrorReason(error, endpoint)
      });
    }
  }

  /**
   * The authenticated user's own authorizations for a resource type, and
   * whether the cluster checks authorizations at all.
   */
  getAuthorizations({ endpoint, resourceType }) {
    return this._call('get authorizations', endpoint, async (target, context) => {
      const { items, authorizationsEnabled } = await this._getApi().searchAuthorizations({
        target,
        own: true,
        resourceType
      }, context);

      return { items, authorizationsEnabled };
    });
  }

  /**
   * Search cluster variables. The renderer filters by metadata only
   * (`{ metadata: { <key>: { $eq: <value> } } }`).
   */
  searchClusterVariables({ endpoint, filter = {} }) {
    return this._call('search cluster variables', endpoint, async (target, context) => {
      const { items } = await this._getApi().searchClusterVariables({
        target,
        metadata: toMetadataFilter(filter.metadata)
      }, context);

      return { items };
    });
  }

  getClusterVariable({ endpoint, name }) {
    return this._call('get cluster variable', endpoint, (target, context) => {
      return this._getApi().getClusterVariable({ target, name }, context);
    });
  }

  createClusterVariable({ endpoint, variable }) {
    return this._call('create cluster variable', endpoint, (target, context) => {
      return this._getApi().createClusterVariable({ target, ...variable }, context);
    });
  }

  updateClusterVariable({ endpoint, name, variable }) {
    return this._call('update cluster variable', endpoint, (target, context) => {
      return this._getApi().updateClusterVariable({
        target,
        name,
        value: variable.value,
        metadata: variable.metadata
      }, context);
    });
  }

  /**
   * List the secret references (`camunda.secrets.<name>`). Names only,
   * never values.
   */
  listSecrets({ endpoint }) {
    return this._call('list secrets', endpoint, (target, context) => {
      return this._getApi().listSecrets({ target }, context);
    });
  }

  /**
   * Run a c8ctl service on the endpoint's cluster. A failure carries the
   * error reason and, if the cluster answered, its HTTP status (the
   * credential manager tells an older cluster from an unreachable one).
   */
  async _call(operation, endpoint, run) {
    try {
      const response = await run(await this._getTarget(endpoint), await this._context());

      return { success: true, response };
    } catch (error) {
      const status = error && error.problem && error.problem.status;

      return this._failure(operation, error, {
        reason: toErrorReason(error, endpoint),
        ...(status ? { status } : {})
      });
    }
  }

  async _search(operation, endpoint, filter) {
    try {
      const { items } = await this._getApi()[operation]({
        target: await this._getTarget(endpoint),
        tenantId: endpoint.tenantId || undefined,
        ...filter
      }, await this._context());

      return { success: true, response: { items } };
    } catch (error) {
      return this._failure(operation, error, {
        reason: toErrorReason(error, endpoint)
      });
    }
  }

  async _context(options = {}) {
    return {
      modelerDir: this._modelerDir,
      fetch: await this._getFetch(),

      // fail an interactive call after one token attempt, not five with backoff
      env: { CAMUNDA_OAUTH_RETRY_MAX: '1' },
      sdkLogLevel: 'silent',
      ...options
    };
  }

  /**
   * A `fetch` that trusts the certificate of the `zeebe-ssl-certificate`
   * flag and the certificates of the OS keychain, and connects through the
   * proxy of `HTTP(S)_PROXY` / `NO_PROXY`. Local hosts are never proxied.
   */
  async _getFetch() {
    if (this._fetch) {
      return this._fetch;
    }

    const { EnvHttpProxyAgent } = require('undici');

    const certificates = [ ...await getSystemCertificates() ];

    const customCertificatePath = this._flags.get('zeebe-ssl-certificate');

    if (customCertificatePath) {
      try {
        certificates.push(fs.readFileSync(customCertificatePath, 'utf8'));
      } catch (error) {
        log.error('failed to read zeebe-ssl-certificate', error);
      }
    }

    const ca = certificates.length ? certificates : tls.rootCertificates;

    const dispatcher = new EnvHttpProxyAgent({
      connect: { ca },
      proxyTls: { ca },
      noProxy: getNoProxy(process.env)
    });

    this._fetch = (input, init) => fetch(input, { ...init, dispatcher });

    return this._fetch;
  }

  _failure(operation, error, result) {
    if (!this._getApi().isC8ctlError(error)) {
      throw error;
    }

    log.error(`${ operation } failed`, error.toJSON());

    return { success: false, ...result };
  }
}

module.exports = C8ctl;

module.exports.TARGET_TYPES = TARGET_TYPES;
module.exports.AUTH_TYPES = AUTH_TYPES;
module.exports.SAAS_OAUTH_URL = SAAS_OAUTH_URL;

/**
 * Route a `zeebe:*` call to c8ctl. A gRPC endpoint fails without a request:
 * the Modeler connects through the REST API only.
 *
 * @param {C8ctl} c8ctl
 *
 * @returns {(method: string, options: { endpoint: object }) => Promise<object>}
 */
module.exports.createZeebeRouter = function createZeebeRouter(c8ctl) {
  return async function route(method, options) {
    const { endpoint } = options;

    if (isGrpcEndpoint(endpoint)) {
      return {
        success: false,
        reason: ERROR_REASONS.GRPC_URL,
        response: {
          code: ERROR_REASONS.GRPC_URL,
          message: 'gRPC connections are not supported. Use the REST API URL.'
        }
      };
    }

    return method === 'checkConnection'
      ? c8ctl.getGatewayVersion(options)
      : c8ctl[method](options);
  };
};

/**
 * Whether the endpoint is a gRPC address: a `grpc(s)://` URL, a SaaS gRPC URL
 * (`<cluster-id>.<region>.zeebe.camunda.io`), or the default gRPC port.
 */
function isGrpcEndpoint(endpoint) {
  const { type, url = '' } = endpoint || {};

  if (/^grpcs?:\/\//i.test(url)) {
    return true;
  }

  if (type === TARGET_TYPES.CAMUNDA_CLOUD) {
    return isGrpcSaasUrl(url);
  }

  try {
    return new URL(url).port === GRPC_PORT;
  } catch (error) {
    return false;
  }
}


/**
 * Whether a self-managed URL answered, but without the REST API. SaaS is
 * excluded: it also answers 404 for a request without a valid token.
 */
function isNoRestApi(error, endpoint) {
  return endpoint.type !== TARGET_TYPES.CAMUNDA_CLOUD
    && error.code === 'not-found';
}

/**
 * The `NO_PROXY` hosts of the environment plus the local hosts.
 */
function getNoProxy(env) {
  const noProxy = env.no_proxy ?? env.NO_PROXY ?? '';

  if (noProxy.trim() === '*') {
    return '*';
  }

  return [ noProxy, ...LOCAL_HOSTS ].filter(Boolean).join(',');
}

/**
 * Whether two endpoints have the same settings, so one client serves both.
 */
function isEndpointEqual(endpoint1, endpoint2) {
  const keys1 = Object.keys(endpoint1);
  const keys2 = Object.keys(endpoint2);

  return keys1.length === keys2.length
    && keys1.every(key => endpoint1[key] === endpoint2[key]);
}

function hasSecret(endpoint) {
  return !!(endpoint.clientSecret || endpoint.basicAuthPassword);
}

/**
 * Whether the endpoint has the settings of the profile that the Modeler
 * shows: URL, authentication, and the fields the secret belongs to.
 */
function isProfileEndpoint(profile, endpoint) {
  const config = toClusterConfig(endpoint);

  const keys = [ 'baseUrl', 'authStrategy' ];

  if (config.authStrategy === 'BASIC') {
    keys.push('username');
  }

  if (config.authStrategy === 'OAUTH') {
    keys.push('clientId');
  }

  if (config.authStrategy === 'OAUTH' && endpoint.type !== TARGET_TYPES.CAMUNDA_CLOUD) {
    keys.push('oAuthUrl', 'audience', 'scope');
  }

  return keys.every(key => (config[key] || '') === (profile[key] || ''));
}

/**
 * @param {object} endpoint - an endpoint from the renderer
 *
 * @returns {{ cluster: object }} c8ctl target
 */
function toTarget(endpoint) {
  return { cluster: toClusterConfig(endpoint) };
}

/**
 * `{ <key>: { $eq: <value> } }` → `{ <key>: <value> }`
 */
function toMetadataFilter(metadata) {
  if (!metadata) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(metadata).map(([ key, filter ]) => [ key, filter.$eq ])
  );
}

function toClusterConfig(endpoint) {
  const { authType, type, url } = endpoint;

  if (type === TARGET_TYPES.CAMUNDA_CLOUD) {
    return {
      baseUrl: url,
      authStrategy: 'OAUTH',
      clientId: endpoint.clientId,
      clientSecret: endpoint.clientSecret,
      oAuthUrl: SAAS_OAUTH_URL,
      audience: endpoint.audience,
      scope: endpoint.scope
    };
  }

  if (authType === AUTH_TYPES.BASIC) {
    return {
      baseUrl: url,
      authStrategy: 'BASIC',
      username: endpoint.basicAuthUsername,
      password: endpoint.basicAuthPassword
    };
  }

  if (authType === AUTH_TYPES.OAUTH) {
    return {
      baseUrl: url,
      authStrategy: 'OAUTH',
      clientId: endpoint.clientId,
      clientSecret: endpoint.clientSecret,
      oAuthUrl: endpoint.oauthURL,
      audience: endpoint.audience,
      scope: endpoint.scope
    };
  }

  return {
    baseUrl: url,
    authStrategy: 'NONE'
  };
}

/**
 * Map a c8ctl error code to the reason the renderer shows a message for.
 */
function toErrorReason(error, endpoint) {
  const saas = endpoint.type === TARGET_TYPES.CAMUNDA_CLOUD;
  const status = error.problem && error.problem.status;

  switch (error.code) {
  case 'connection-failed':
    if (error.field === 'oAuthUrl') {
      return ERROR_REASONS.OAUTH_URL;
    }

    return saas
      ? ERROR_REASONS.CLUSTER_UNAVAILABLE
      : ERROR_REASONS.CONTACT_POINT_UNAVAILABLE;
  case 'unauthorized':
    return saas
      ? ERROR_REASONS.INVALID_CREDENTIALS
      : ERROR_REASONS.UNAUTHORIZED;
  case 'forbidden':
    return ERROR_REASONS.FORBIDDEN;
  case 'invalid-connection':
    return endpoint.authType === AUTH_TYPES.OAUTH
      ? ERROR_REASONS.OAUTH_URL
      : ERROR_REASONS.UNKNOWN;
  default:
    return UNAVAILABLE_HTTP_STATUSES.includes(status)
      ? ERROR_REASONS.CLUSTER_TEMPORARILY_UNAVAILABLE
      : ERROR_REASONS.UNKNOWN;
  }
}

/**
 * Map a c8ctl deploy result to the deployment response the renderer uses:
 * the cluster's response plus the fields of the former gRPC response that
 * the renderer reads.
 */
function toDeployResponse({ deployment }) {
  return {
    ...deployment,
    key: deployment.deploymentKey,
    deployments: deployment.deployments.map(toRendererDeployment)
  };
}

function toRendererDeployment(deployment) {
  const {
    processDefinition,
    decisionDefinition,
    decisionRequirements
  } = deployment;

  if (processDefinition) {
    return {
      ...deployment,
      process: {
        ...processDefinition,
        bpmnProcessId: processDefinition.processDefinitionId,
        version: processDefinition.processDefinitionVersion
      }
    };
  }

  if (decisionDefinition) {
    return {
      ...deployment,
      decision: {
        ...decisionDefinition,
        decisionId: decisionDefinition.decisionDefinitionId,
        dmnDecisionId: decisionDefinition.decisionDefinitionId,
        dmnDecisionName: decisionDefinition.name,
        dmnDecisionRequirementsId: decisionDefinition.decisionRequirementsId,
        decisionKey: decisionDefinition.decisionDefinitionKey
      }
    };
  }

  if (decisionRequirements) {
    return {
      ...deployment,
      decisionRequirements: {
        ...decisionRequirements,
        dmnDecisionRequirementsId: decisionRequirements.decisionRequirementsId,
        dmnDecisionRequirementsName: decisionRequirements.decisionRequirementsName
      }
    };
  }

  return deployment;
}

/**
 * Map a c8ctl error to the serialized error the renderer shows. `code` is
 * c8ctl's stable error code.
 */
function toErrorResponse(error) {
  const { code, message, problem } = error;

  return {
    code,
    message,
    ...(problem && problem.detail ? { detail: problem.detail, details: problem.detail } : {})
  };
}

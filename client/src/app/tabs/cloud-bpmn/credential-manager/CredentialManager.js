/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { PureComponent } from 'react';

import debug from 'debug';

import { TooltipProvider } from '@camunda/design-system';

import { CredentialEditorController } from '@bpmn-io/credential-editor';

import { createReferencedInstancesSync } from '@camunda/modeler-core/configurations';

import { createConfigurationValidation } from '@camunda/modeler-core/probes';

import '@bpmn-io/credential-editor/assets/credential-editor.css';

import { KeyboardInteractionTrap } from '../../../../shared/ui/trap';

import { EventsContext } from '../../../EventsContext';

import { NO_CONNECTION_ID } from '../../../../plugins/zeebe-plugin/connection-manager-plugin/constants';

import {
  CONNECTION_CHECK_ERROR_REASONS
} from '../../../../plugins/zeebe-plugin/deployment-plugin/ConnectionCheckErrors';

import { debounce } from '../../../../util';

const log = debug('CredentialManager');

/**
 * @typedef {Object} ConfigurationInstance
 * @property {string} name - cluster-variable name
 * @property {Object} metadata - credential metadata (kind, configurationTemplate, ...)
 * @property {string} [icon] - configuration-template icon contents
 */

const CONFIGURATION_UNAVAILABLE_MESSAGES = {
  offline: 'Connect to Camunda to manage credentials.',
  unsupportedProtocol: 'Credentials require a REST connection to Camunda. The current connection uses gRPC.',
  unsupported: 'Your connection does not support credentials. Camunda 8.10 or later is required.'
};

const SUPPORTED_PROTOCOL = 'rest';

const SEARCH_PAGE_SIZE = 100;

const REFERENCES_RETRY_DELAY = 1000;

const REFERENCES_RETRY_MAX_DELAY = 30000;

// any credential; probes whether the cluster supports credentials
const CREDENTIALS_FILTER = { metadata: { kind: { '$eq': 'CREDENTIAL' } } };

const CHOOSER_SERVICES = [ 'eventBus', 'configurationInstances', 'configurationTemplates' ];

const CREDENTIAL_VARIABLE_KIND = 'SECRET_REFERENCE';

const CREDENTIAL_CREATE_FORBIDDEN_MESSAGE =
  'You do not have permission to create credentials. Contact your administrator.';

const CREDENTIAL_UPDATE_FORBIDDEN_MESSAGE =
  'You do not have permission to update credentials. Contact your administrator.';

/**
 * Hosts the element-template credential chooser for a cloud BPMN tab: feeds the
 * `configurationInstances` registry from the connected cluster and connects the
 * shared credential editor to it.
 */
export default class CredentialManager extends PureComponent {

  static contextType = EventsContext;

  constructor(props) {
    super(props);

    this.state = { editorOpen: false };

    this.host = this.createHost();

    this.updateConfigurationInstancesDebounced = debounce(() => this.updateConfigurationInstances());
    this._configurationUpdatePromise = null;
    this._configurationUpdatePending = false;
    this._connectionStatus = undefined;
    this._configurationTemplates = new Set();
    this._configurationGeneration = 0;
    this._clusterCapable = false;
    this._referencesStale = false;
    this._referencesRetryAttempt = 0;
    this._referencesRetryTimer = null;
  }

  async componentDidMount() {
    const eventBus = this.getService('eventBus');

    eventBus.on('import.done', this.updateConfigurationInstancesDebounced);
    eventBus.on('elementTemplates.changed', this.updateConfigurationInstancesDebounced);
    eventBus.on('elements.changed', this.handleElementsChanged);

    this._connectionSubscription = this.context.subscribe(
      'connectionManager.connectionStatusChanged',
      this.handleConnectionStatusChanged
    );

    await this.createConfigurationServices();

    if (!this._unmounted) {
      this.updateConfigurationInstances();
    }
  }

  componentWillUnmount() {
    const eventBus = this.getService('eventBus');

    eventBus.off('import.done', this.updateConfigurationInstancesDebounced);
    eventBus.off('elementTemplates.changed', this.updateConfigurationInstancesDebounced);
    eventBus.off('elements.changed', this.handleElementsChanged);

    this._configurationGeneration++;
    this._unmounted = true;
    this.updateConfigurationInstancesDebounced.cancel();
    clearTimeout(this._referencesRetryTimer);

    if (this._connectionSubscription) {
      this._connectionSubscription.cancel();
    }

    this.instancesSync?.destroy();
    this.validation?.destroy();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.file !== this.props.file) {
      this.updateConfigurationInstances();
    }
  }

  getService(name, strict = true) {
    return this.props.modeler.get(name, strict);
  }

  /**
   * Push state into the credential chooser's `configurationInstances` registry,
   * logging what is set for diagnostics (e.g. the resolved create/update
   * permissions and why the chooser is available or not).
   *
   * @param {Object} configurationInstances
   * @param {Object} state
   */
  setConfigurationInstancesState(configurationInstances, state) {
    log('setting configuration instances state', state);

    configurationInstances.setState(state);
  }

  /**
   * Resolve the cluster endpoint the tab is connected to.
   *
   * @returns {Promise<Object|null>} the endpoint, or null when there is no usable connection
   */
  async getEndpoint() {
    const { deployment, file, tabId } = this.props;

    const endpoint = await deployment.getConnectionForTab({ id: tabId, file });

    if (!endpoint || endpoint.id === NO_CONNECTION_ID) {
      return null;
    }

    return endpoint;
  }

  /**
   * Feed the credential chooser's `configurationInstances` registry from the
   * connected cluster, or mark it unavailable when there is no usable connection.
   *
   * @param {Object} [connectionStatus] - latest status from the connection check, defaults to the last known one
   */
  async updateConfigurationInstances(connectionStatus) {
    this._configurationGeneration++;

    // status is only emitted on change, so keep the last one for other reloads
    if (connectionStatus) {
      this._connectionStatus = connectionStatus;
    }

    if (this._configurationUpdatePromise) {
      this._configurationUpdatePending = true;

      return this._configurationUpdatePromise;
    }

    this._configurationUpdatePromise = this.runConfigurationUpdates();

    try {
      await this._configurationUpdatePromise;
    } finally {
      this._configurationUpdatePromise = null;
    }
  }

  async runConfigurationUpdates() {
    do {
      this._configurationUpdatePending = false;

      await this.updateConfigurationInstancesOnce(this._connectionStatus);
    } while (this._configurationUpdatePending && !this._unmounted);
  }

  async updateConfigurationInstancesOnce(connectionStatus) {
    const generation = this._configurationGeneration;
    const configurationInstances = this.getService('configurationInstances', false);

    if (!configurationInstances) {
      return;
    }

    this._configurationTemplates = this.getUsedConfigurationTemplates();
    this._clusterCapable = false;

    const endpoint = await this.getEndpoint();

    if (generation !== this._configurationGeneration) {
      return;
    }

    const endpointKey = JSON.stringify(endpoint);

    if (this._endpointKey !== undefined && endpointKey !== this._endpointKey) {
      this.instancesSync?.destroy();
      this.validation?.destroy();
      this.setConfigurationInstancesState(configurationInstances, {
        selectableInstances: [],
        referencedInstances: []
      });
      this.createConfigurationServices();
    }

    this._endpointKey = endpointKey;

    // the tab may have switched connections since this status was emitted
    const endpointStatus = connectionStatus?.connectionId === endpoint?.id ? connectionStatus : undefined;

    const unavailableState = getUnavailableState(endpoint, endpointStatus);

    if (unavailableState) {
      this.setConfigurationInstancesState(configurationInstances, unavailableState);

      return;
    }

    this.setConfigurationInstancesState(configurationInstances, { available: true, loading: true, error: false });

    try {
      await this.loadConfigurationInstances(configurationInstances, endpoint, generation);
    } catch (error) {
      if (generation === this._configurationGeneration) {
        this.setConfigurationInstancesState(configurationInstances, { loading: false, error: true });
      }
    }
  }

  /**
   * Query the cluster for credential permissions and instances and push the
   * result into the `configurationInstances` registry.
   *
   * @param {Object} configurationInstances - the registry to feed
   * @param {Object} endpoint - the connected cluster endpoint
   * @param {number} generation - the current connection/load generation
   */
  async loadConfigurationInstances(configurationInstances, endpoint, generation) {
    const filters = getConfigurationSearchFilters(this._configurationTemplates);

    // without templates in use, a single page tells whether credentials are supported
    const [ authorizationsResult, variablesResults ] = await Promise.all([
      this.getAllAuthorizations(endpoint),
      filters.length
        ? Promise.all(filters.map(filter => this.getAllClusterVariables(endpoint, filter)))
        : Promise.all([
          this.props.zeebeApi.searchClusterVariables({ endpoint }, CREDENTIALS_FILTER, { limit: 1 })
        ])
    ]);

    const failedVariablesResult = variablesResults.find(result => !result.success);

    if (generation !== this._configurationGeneration) {
      return;
    }

    if (failedVariablesResult) {
      this.setConfigurationInstancesState(
        configurationInstances,
        getConfigurationUnavailableState(failedVariablesResult)
      );

      return;
    }

    const selectableInstances = filters.length
      ? toSelectableInstances(uniqueByName(variablesResults.flatMap(result => result.response.items)))
        .map(instance => this.withInstanceIcon(instance))
      : [];

    this._clusterCapable = true;

    this.setConfigurationInstancesState(configurationInstances, {
      available: true,
      error: false,
      permissions: getConfigurationPermissions(authorizationsResult),
      selectableInstances
    });

    await this.syncReferencedInstances(configurationInstances, generation);
  }

  /**
   * Re-resolve all referenced instances against the current selectable ones;
   * stays loading until then so the chooser does not flash missing states.
   *
   * @param {Object} configurationInstances
   * @param {number} generation
   */
  async syncReferencedInstances(configurationInstances, generation) {
    await this.syncReferences();

    if (generation === this._configurationGeneration) {
      this.setConfigurationInstancesState(configurationInstances, { loading: false });
    }
  }

  /**
   * Re-resolve all references; a fetch that cannot complete marks them stale
   * and schedules another sync.
   */
  async syncReferences() {
    if (!this.instancesSync || this._unmounted) {
      return;
    }

    clearTimeout(this._referencesRetryTimer);
    this._referencesRetryTimer = null;
    this._referencesStale = false;
    this._referencesSyncs = (this._referencesSyncs || 0) + 1;
    this._syncingReferences = true;

    try {
      await this.instancesSync.sync();
    } finally {
      this._syncingReferences = false;
    }

    if (!this._referencesStale) {
      this._referencesRetryAttempt = 0;
    }
  }

  markReferencesStale() {
    this._referencesStale = true;

    if (this._referencesRetryTimer || this._unmounted) {
      return;
    }

    const delay = Math.min(
      REFERENCES_RETRY_DELAY * 2 ** this._referencesRetryAttempt++,
      REFERENCES_RETRY_MAX_DELAY
    );

    this._referencesRetryTimer = setTimeout(() => this.syncReferences(), delay);
  }

  /**
   * Retry stale references right away, e.g. once the cluster answered again;
   * a running reload syncs on its own.
   */
  retryStaleReferences() {
    if (this._referencesStale && this._clusterCapable
      && !this._syncingReferences && !this._configurationUpdatePromise) {
      this.syncReferences();
    }
  }

  /**
   * @param {Object} result - a `zeebeApi` result
   *
   * @returns {Object} the result
   */
  trackRequest(result) {
    if (result && result.success) {
      this.retryStaleReferences();
    }

    return result;
  }

  getAllAuthorizations(endpoint) {
    return getAllSearchResults(page => {
      return this.props.zeebeApi.getAuthorizations({ endpoint }, 'CLUSTER_VARIABLE', page);
    });
  }

  getAllClusterVariables(endpoint, filter) {
    return getAllSearchResults(page => {
      return this.props.zeebeApi.searchClusterVariables({ endpoint }, filter, page);
    });
  }

  /**
   * Create the shared services that keep referenced instances in sync and
   * validate chosen connections against the connected cluster.
   */
  createConfigurationServices() {
    const elementTemplates = this.getService('elementTemplates', false);
    const configurationInstances = this.getService('configurationInstances', false);

    if (!elementTemplates || !configurationInstances) {
      return;
    }

    this.instancesSync = createReferencedInstancesSync({
      modeler: this.props.modeler,
      fetchByName: this.fetchInstanceByName
    });

    this.validation = createConfigurationValidation({
      modeler: this.props.modeler,
      probe: this.probe
    });

    return this.instancesSync.initialSync;
  }

  /**
   * Send a probe to the connected cluster and pass on the raw HTTP response.
   *
   * @param {{ probeId: string, input: string }} probe
   *
   * @returns {Promise<{ status: number, body?: Object }>}
   */
  probe = async ({ probeId, input }) => {
    const endpoint = await this.getUsableEndpoint();

    if (!endpoint) {
      throw new Error('No usable connection to Camunda 8.');
    }

    const result = await this.props.zeebeApi.createProbe({ endpoint }, { probeId, input });

    if (result.success) {
      return { status: 200, body: result.response };
    }

    if (!result.status) {
      throw new Error(result.reason || 'Probe failed.');
    }

    return { status: result.status, body: result.response };
  };

  /**
   * Fetch a referenced configuration instance from the connected cluster.
   *
   * @param {string} name
   *
   * @returns {Promise<ConfigurationInstance|null>}
   */
  fetchInstanceByName = async (name) => {

    // clusters without credentials answer 404 for any name
    const endpoint = this._clusterCapable && await this.getUsableEndpoint();

    if (!endpoint) {
      return null;
    }

    const result = await this.props.zeebeApi.getClusterVariable({ endpoint }, name);

    if (!result.success) {
      if (!result.status || result.status >= 500) {
        this.markReferencesStale();
      }

      return null;
    }

    this.trackRequest(result);

    if (!result.response || !result.response.metadata) {
      return null;
    }

    return this.withInstanceIcon({ name, metadata: result.response.metadata });
  };

  /**
   * @returns {Promise<Object|null>} the tab's endpoint, unless it is known to be unusable
   */
  async getUsableEndpoint() {
    const endpoint = await this.getEndpoint();
    const status = this._connectionStatus?.connectionId === endpoint?.id ? this._connectionStatus : undefined;

    return getUnavailableState(endpoint, status) ? null : endpoint;
  }

  /** @param {Object} [connectionStatus] */
  handleConnectionStatusChanged = async (connectionStatus = {}) => {
    const endpoint = await this.getEndpoint();

    if (endpoint && connectionStatus.connectionId !== endpoint.id) {
      return;
    }

    const syncs = this._referencesSyncs;

    await this.updateConfigurationInstances(connectionStatus);

    // retry unless the reload just synced
    if (syncs === this._referencesSyncs) {
      this.retryStaleReferences();
    }
  };

  handleElementsChanged = ({ elements }) => {
    const configurationTemplates = getConfigurationTemplateIds(
      elements,
      this.getService('elementTemplates', false)
    );

    if (configurationTemplates.isSubsetOf(this._configurationTemplates)) {
      return;
    }

    this.updateConfigurationInstancesDebounced();
  };

  /**
   * Connect the credential editor to the cluster the tab is connected to.
   *
   * @returns {import('@bpmn-io/credential-editor').CredentialHost}
   */
  createHost() {
    const write = async (operation, forbiddenMessage, fallbackMessage) => {
      const endpoint = await this.getEndpoint();

      if (!endpoint) {
        throw new Error('No connection to Camunda 8.');
      }

      const result = this.trackRequest(await operation(endpoint));

      if (!result.success) {
        throw new Error(result.reason === 'FORBIDDEN' ? forbiddenMessage : result.reason || fallbackMessage);
      }
    };

    return {
      getCredential: async name => {
        const endpoint = await this.getEndpoint();

        if (!endpoint) {
          throw new Error('No connection to Camunda 8.');
        }

        const result = this.trackRequest(await this.props.zeebeApi.getClusterVariable({ endpoint }, name));

        if (!result.success) {
          throw new Error(result.reason || 'Could not read the credential.');
        }

        return { value: result.response.value };
      },

      createCredential: ({ name, value, metadata }) => write(
        endpoint => this.props.zeebeApi.createClusterVariable(
          { endpoint },
          { name, value, kind: CREDENTIAL_VARIABLE_KIND, metadata }
        ),
        CREDENTIAL_CREATE_FORBIDDEN_MESSAGE,
        'Could not create the credential.'
      ),

      updateCredential: ({ name, value, metadata }) => write(
        endpoint => this.props.zeebeApi.updateClusterVariable({ endpoint }, name, { value, metadata }),
        CREDENTIAL_UPDATE_FORBIDDEN_MESSAGE,
        'Could not update the credential.'
      ),

      getSecretReferences: async () => {
        const endpoint = await this.getEndpoint();

        if (!endpoint) {
          return null;
        }

        const result = this.trackRequest(await this.props.zeebeApi.listSecrets({ endpoint }));

        return result.success && result.response ? result.response.references : null;
      }
    };
  }

  handleSaved = async ({ instance }) => {
    await this.refreshSavedInstance(instance);

    // re-check the saved connection against the refreshed instance
    return this.validation?.check(instance.name);
  };

  handleEditorOpenChange = (editorOpen) => {
    this.setState({ editorOpen });
  };

  handleCredentialEditorError = (error) => {
    this.props.onError({ error });
  };

  getUsedConfigurationTemplates() {
    const elementRegistry = this.getService('elementRegistry', false);

    return getConfigurationTemplateIds(
      elementRegistry ? elementRegistry.getAll() : [],
      this.getService('elementTemplates', false)
    );
  }

  /**
   * Attach the credential's configuration-template icon so the chooser can show
   * it per instance.
   *
   * @param {ConfigurationInstance} instance
   *
   * @returns {ConfigurationInstance}
   */
  withInstanceIcon(instance) {
    const configurationTemplates = this.getService('configurationTemplates', false);

    const { metadata } = instance;

    const template = configurationTemplates && metadata
      && configurationTemplates.get(metadata.configurationTemplate, metadata.configurationTemplateVersion);

    return { ...instance, icon: template && template.icon && template.icon.contents };
  }

  /**
   * Optimistically reflect a saved credential in the registry. The search is
   * eventually consistent and would otherwise keep reporting the old version,
   * leaving an upgrade warning until the next reload.
   *
   * @param {ConfigurationInstance} instance
   */
  refreshSavedInstance(instance) {
    const configurationInstances = this.getService('configurationInstances', false);

    if (!configurationInstances) {
      return;
    }

    this.setConfigurationInstancesState(configurationInstances, {
      loading: true,
      selectableInstances: upsertInstance(configurationInstances.getSelectableInstances(), instance)
    });

    // re-resolve references so they pick up the saved version
    return this.syncReferencedInstances(configurationInstances, this._configurationGeneration);
  }

  render() {

    // the chooser, and with it the credential editor, requires element templates
    if (!CHOOSER_SERVICES.every(name => this.getService(name, false))) {
      return null;
    }

    return (
      <TooltipProvider>
        <CredentialEditorController
          injector={ this.getService('injector') }
          host={ this.host }
          onSaved={ this.handleSaved }
          onError={ this.handleCredentialEditorError }
          onOpenChange={ this.handleEditorOpenChange }
        />

        { this.state.editorOpen && <KeyboardInteractionTrap /> }
      </TooltipProvider>
    );
  }
}


// helpers //////////

/**
 * Fetch every page from a search endpoint using cursor pagination.
 *
 * @param {Function} search
 * @returns {Promise<Object>}
 */
async function getAllSearchResults(search) {
  const items = [];
  let after;
  let hasNextPage = true;

  while (hasNextPage) {
    const page = {
      limit: SEARCH_PAGE_SIZE,
      ...(after ? { after } : {})
    };
    const result = await search(page);

    if (!result.success) {
      return result;
    }

    const responseItems = result.response.items || [];
    const endCursor = result.response.page && result.response.page.endCursor;

    items.push(...responseItems);

    hasNextPage = responseItems.length > 0 && !!endCursor && endCursor !== after;
    after = endCursor;

    if (!hasNextPage) {
      return {
        ...result,
        response: {
          ...result.response,
          items
        }
      };
    }
  }
}

/**
 * Build one server-side credential filter per configuration template.
 *
 * @param {Set<string>} configurationTemplates
 * @returns {Object[]}
 */
function getConfigurationSearchFilters(configurationTemplates) {
  return [ ...configurationTemplates ].map(configurationTemplate => ({
    metadata: {
      kind: { '$eq': 'CREDENTIAL' },
      configurationTemplate: { '$eq': configurationTemplate }
    }
  }));
}

/**
 * Collect the configuration template IDs used by Configuration properties of
 * the element templates applied to the given elements.
 *
 * @param {Object[]} elements
 * @param {Object|null} elementTemplates
 * @returns {Set<string>}
 */
function getConfigurationTemplateIds(elements, elementTemplates) {
  const configurationTemplates = new Set();

  if (!elementTemplates) {
    return configurationTemplates;
  }

  elements.forEach(element => {
    const elementTemplate = elementTemplates.get(element);

    (elementTemplate && elementTemplate.properties || []).forEach(property => {
      if (property.type === 'Configuration' && property.configurationTemplate) {
        configurationTemplates.add(property.configurationTemplate);
      }
    });
  });

  return configurationTemplates;
}

/**
 * De-duplicate configuration instances by cluster-variable name.
 *
 * @param {ConfigurationInstance[]} instances
 * @returns {ConfigurationInstance[]}
 */
function uniqueByName(instances) {
  return [ ...new Map(instances.map(instance => [ instance.name, instance ])).values() ];
}

/**
 * Determine why the credential chooser is unavailable before querying the
 * cluster: no connection, or a connection check that already failed.
 *
 * @param {Object|null} endpoint
 * @param {Object} [connectionStatus]
 *
 * @returns {Object|null} a `configurationInstances` state, or null when available
 */
function getUnavailableState(endpoint, connectionStatus) {
  if (!endpoint) {
    return {
      available: false,
      loading: false,
      unavailableMessage: CONFIGURATION_UNAVAILABLE_MESSAGES.offline
    };
  }

  if (connectionStatus && connectionStatus.success === false) {
    const unsupported = connectionStatus.reason === CONNECTION_CHECK_ERROR_REASONS.UNSUPPORTED_ENGINE;

    return {
      available: false,
      loading: false,
      unavailableMessage: unsupported
        ? CONFIGURATION_UNAVAILABLE_MESSAGES.unsupported
        : CONFIGURATION_UNAVAILABLE_MESSAGES.offline
    };
  }

  if (connectionStatus?.success
    && connectionStatus.response?.protocol
    && connectionStatus.response.protocol !== SUPPORTED_PROTOCOL) {
    return {
      available: false,
      loading: false,
      unavailableMessage: CONFIGURATION_UNAVAILABLE_MESSAGES.unsupportedProtocol
    };
  }

  return null;
}

/**
 * Map cluster-variable search results to chooser instances.
 *
 * @param {Array<Object>} [items]
 *
 * @returns {ConfigurationInstance[]}
 */
function toSelectableInstances(items) {
  return (items || []).map(({ name, metadata }) => ({ name, metadata }));
}

/**
 * Replace the instance with the same name, appending it when it is new.
 *
 * @param {ConfigurationInstance[]} instances
 * @param {ConfigurationInstance} instance
 *
 * @returns {ConfigurationInstance[]}
 */
function upsertInstance(instances, instance) {
  return [
    ...instances.filter(existing => existing.name !== instance.name),
    instance
  ];
}

/**
 * Derive create/update permissions from an authorizations search result.
 *
 * @param {Object} authorizationsResult
 *
 * @returns {{ create: boolean, update: boolean }}
 */
function getConfigurationPermissions(authorizationsResult) {
  if (!authorizationsResult || !authorizationsResult.success) {

    // the authorizations introspection endpoint is not available on every
    // deployment (e.g. self-managed clusters without Identity); the actual
    // write is still enforced server-side, so fail open rather than hiding
    // a capability the user may in fact have
    return { create: true, update: true };
  }

  if (authorizationsResult.response.authorizationsEnabled === false) {
    return { create: true, update: true };
  }

  const permissions = (authorizationsResult.response.items || [])
    .flatMap(item => item.permissionTypes || []);

  return {
    create: permissions.includes('CREATE'),
    update: permissions.includes('UPDATE')
  };
}

/**
 * Map a failed cluster-variable search into a chooser state: a reachable cluster
 * that rejects the request (404 endpoint missing, or 400 metadata filter
 * unsupported pre-8.10) is treated as an unsupported version; a missing status
 * means the cluster could not be reached (offline); anything else is a generic
 * error.
 *
 * @param {Object} variablesResult
 *
 * @returns {Object} a `configurationInstances` state
 */
function getConfigurationUnavailableState(variablesResult) {
  const { status } = variablesResult;

  if (status === 404 || status === 400) {
    return {
      available: false,
      loading: false,
      unavailableMessage: CONFIGURATION_UNAVAILABLE_MESSAGES.unsupported
    };
  }

  if (!status) {
    return {
      available: false,
      loading: false,
      unavailableMessage: CONFIGURATION_UNAVAILABLE_MESSAGES.offline
    };
  }

  return { loading: false, error: true };
}

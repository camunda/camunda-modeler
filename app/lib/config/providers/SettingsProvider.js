/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const log = require('../../log')('app:config:settings');

const DefaultProvider = require('./DefaultProvider');

const generateId = require('../../util/generate-id');

const CONNECTIONS_KEY = 'connectionManagerPlugin.c8connections';

/**
 * Set once the connections in `settings.json` were copied to c8ctl profiles.
 * The copy stays in `settings.json` for earlier Modeler versions.
 */
const CONNECTIONS_IMPORTED_KEY = 'connectionManagerPlugin.c8connectionsImported';

/**
 * The connection to a local Camunda 8 Run a fresh install starts with, as the
 * client's `DEFAULT_ENDPOINT`.
 */
function createDefaultConnection() {
  return {
    id: generateId(),
    name: 'c8run (local)',
    contactPoint: 'http://localhost:8080/v2',
    operateUrl: 'http://localhost:8080/operate',
    tasklistUrl: 'http://localhost:8080/tasklist',
    targetType: 'selfHosted',
    authType: 'none'
  };
}

/**
 * Settings config provider. Reads and writes config to `settings.json`.
 *
 * With connection profiles, the Camunda 8 connections are read from and
 * saved to c8ctl profiles instead, and `get` and `set` return promises.
 * After connections were written, `set` returns them as stored.
 */
class SettingsProvider extends DefaultProvider {

  /**
   * @param {string} path
   * @param {import('../../c8ctl/connection-profiles')} [connectionProfiles]
   * @param {() => object[]|null} [getOldEndpoints] - the endpoints versions
   *   before the connection manager kept in `config.json`
   */
  constructor(path, connectionProfiles = null, getOldEndpoints = () => null) {
    super(path);

    this._connectionProfiles = connectionProfiles;
    this._getOldEndpoints = getOldEndpoints;
  }

  /**
   * Get values from `settings.json`.
   *
   * @returns {*}
   */
  get() {
    if (this._connectionProfiles) {
      return this._getWithConnections();
    }

    return super.get();
  }

  /**
   * Save values to `settings.json`.
   *
   * @param {*} values
   */
  set(_, values) {
    if (this._connectionProfiles) {
      return this._setWithConnections(values);
    }

    this._json = { ...super.get(), ...values };
    this._writeFile();
  }

  async _getWithConnections() {
    const {
      [ CONNECTIONS_KEY ]: connections,
      [ CONNECTIONS_IMPORTED_KEY ]: imported,
      ...values
    } = super.get();

    try {
      if (!imported) {
        await this._importConnections(this._getConnectionsToImport());
      }

      return {
        ...values,
        [ CONNECTIONS_KEY ]: await this._connectionProfiles.list()
      };
    } catch (error) {

      // e.g. a broken `profiles.json`: the other settings still load
      log.error('failed to read connections', error);

      return values;
    }
  }

  async _setWithConnections(values) {
    const {
      [ CONNECTIONS_KEY ]: connections,
      [ CONNECTIONS_IMPORTED_KEY ]: _,
      ...otherValues
    } = values;

    this._json = { ...super.get(), ...otherValues };
    this._writeFile();

    if (!Array.isArray(connections)) {
      return;
    }

    try {
      const changed = await this._saveConnections(connections);

      // the connections as stored, without the secrets the user entered
      if (changed) {
        return { [ CONNECTIONS_KEY ]: await this._connectionProfiles.list() };
      }
    } catch (error) {
      log.error('failed to save connections', error);

      // the connections as last stored, without the secrets the user entered
      const stored = this._connectionProfiles.getStored();

      if (stored) {
        return { [ CONNECTIONS_KEY ]: stored };
      }
    }
  }

  /**
   * @returns {Promise<boolean>} whether profiles were written
   */
  async _saveConnections(connections) {

    // not imported yet, e.g. as `profiles.json` could not be read on start
    if (!this._isImported()) {
      await this._importConnections(this._getConnectionsToImport());

      return true;
    }

    const { removed, changed } = await this._connectionProfiles.save(connections);

    // a removed connection must not come back for c8ctl through `settings.json`
    const json = super.get();

    if (removed.length && Array.isArray(json[ CONNECTIONS_KEY ])) {
      json[ CONNECTIONS_KEY ] = json[ CONNECTIONS_KEY ].filter(({ id }) => !removed.includes(id));
      this._writeFile();
    }

    return changed;
  }

  /**
   * The connections to import, so their secrets never pass the renderer: the
   * connections in `settings.json`, or, for a version before the connection
   * manager or a fresh install, the endpoints in `config.json` and the
   * default connection.
   */
  _getConnectionsToImport() {
    const connections = super.get()[ CONNECTIONS_KEY ];

    if (Array.isArray(connections)) {
      return connections;
    }

    return [ ...(this._getOldEndpoints() || []), createDefaultConnection() ]
      .map(connection => connection.id ? connection : { ...connection, id: generateId() });
  }

  async _importConnections(connections) {
    await this._connectionProfiles.import(connections);

    super.get()[ CONNECTIONS_IMPORTED_KEY ] = true;
    this._writeFile();
  }

  _isImported() {
    return super.get()[ CONNECTIONS_IMPORTED_KEY ] === true;
  }
}

module.exports = SettingsProvider;

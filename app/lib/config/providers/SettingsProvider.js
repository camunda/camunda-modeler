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

const CONNECTIONS_KEY = 'connectionManagerPlugin.c8connections';

/**
 * Set once the connections in `settings.json` were copied to c8ctl profiles.
 * The copy stays in `settings.json` for earlier Modeler versions.
 */
const CONNECTIONS_IMPORTED_KEY = 'connectionManagerPlugin.c8connectionsImported';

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
   */
  constructor(path, connectionProfiles = null) {
    super(path);

    this._connectionProfiles = connectionProfiles;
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
      if (!imported && Array.isArray(connections)) {
        await this._importConnections(connections);
      }

      // without connections yet, the client adds the default ones
      if (!this._isImported()) {
        return values;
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
    }
  }

  /**
   * @returns {Promise<boolean>} whether profiles were written
   */
  async _saveConnections(connections) {

    // not imported yet, e.g. as `profiles.json` could not be read on start
    if (!this._isImported()) {
      const oldConnections = super.get()[ CONNECTIONS_KEY ];

      await this._importConnections(Array.isArray(oldConnections) ? oldConnections : connections);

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

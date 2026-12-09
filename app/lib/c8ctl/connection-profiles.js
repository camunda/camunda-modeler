/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const EventEmitter = require('events');

const log = require('../log')('app:c8ctl:connections');

const generateId = require('../util/generate-id');

const {
  AUTH_TYPES,
  SAAS_OAUTH_URL,
  TARGET_TYPES
} = require('.');

const AUTH_STRATEGIES = {
  BASIC: 'BASIC',
  NONE: 'NONE',
  OAUTH: 'OAUTH'
};

/**
 * The profile fields the Modeler edits, without secrets. Others, e.g.
 * headers set through the CLI, are kept as they are.
 */
const PROFILE_FIELDS = [
  'name',
  'baseUrl',
  'targetType',
  'tenantId',
  'operateUrl',
  'tasklistUrl',
  'authStrategy',
  'clientId',
  'oAuthUrl',
  'audience',
  'scope',
  'username'
];

const SECRET_FIELDS = [ 'clientSecret', 'password' ];

/**
 * The profile fields a stored secret belongs to. If one changes without a
 * new secret, the stored secret is removed, so it is never sent to another
 * host. The connection dialog asks for the secret again on the same fields
 * (`SECRET_SCOPE_KEYS` in `ConnectionManagerSettingsProperties.js`).
 */
const SECRET_SCOPE_FIELDS = [
  'baseUrl',
  'authStrategy',
  'clientId',
  'oAuthUrl',
  'audience',
  'scope',
  'username'
];

/**
 * The Modeler's Camunda 8 connections, backed by c8ctl profiles: c8ctl
 * stores them, so the Modeler, the CLI and other hosts share them.
 *
 * Connections carry no stored secrets, only whether one is stored
 * (`hasClientSecret`, `hasPassword`). A secret in a saved connection was
 * typed by the user and replaces the stored one.
 *
 * Emits `save:failed` with `{ name?, message }[]` when connections could not
 * be saved; without a name, none could.
 */
class ConnectionProfiles extends EventEmitter {

  /**
   * @param {import('.')} c8ctl
   */
  constructor(c8ctl) {
    super();

    this._c8ctl = c8ctl;

    // the connections the Modeler knows, by id: changes are saved relative to
    // them; `null` until they were read
    this._known = null;

    // the connections as last read, without secrets
    this._stored = null;

    this._queue = Promise.resolve();
  }

  /**
   * @returns {Promise<object[]>} connections
   */
  list() {
    return this._enqueue(() => this._list());
  }

  /**
   * The connections as last read, without secrets: what the renderer shows
   * when a save failed.
   *
   * @returns {object[]|null}
   */
  getStored() {
    return this._stored;
  }

  /**
   * Add connections that have no profile yet, e.g. the connections of an
   * earlier Modeler version.
   *
   * @param {object[]} connections
   */
  import(connections) {
    return this._enqueue(() => this._import(connections));
  }

  /**
   * Save the connections the Modeler edited: add, update, and remove the
   * matching profiles. Profiles the Modeler doesn't know stay.
   *
   * @param {object[]} connections
   *
   * @returns {Promise<{ removed: string[], changed: boolean }>} ids of the
   *   removed connections, and whether profiles were written
   */
  save(connections) {
    return this._enqueue(() => this._save(connections)).catch(error => {

      // e.g. an unreadable `profiles.json`: no connection could be saved
      this.emit('save:failed', [ { message: error.message } ]);

      throw error;
    });
  }

  _enqueue(fn) {
    const result = this._queue.then(fn);

    this._queue = result.catch(() => {});

    return result;
  }

  async _list() {
    const connections = [];

    for (const profile of await this._c8ctl.listProfiles()) {

      // the Modeler links files to connections by id; profiles created by
      // a c8ctl version before ids were generated have none
      if (!profile.id) {
        try {
          profile.id = generateId();

          await this._c8ctl.updateProfile(profile.name, { id: profile.id });
        } catch (error) {
          log.error('failed to set profile id', profile.name, error);

          continue;
        }
      }

      connections.push(toConnection(profile));
    }

    this._known = toMap(connections);
    this._stored = connections;

    // the CLI may have changed a secret or a header, which the cached
    // cluster client still holds; the connections don't show either
    this._c8ctl.resetClient();

    return connections;
  }

  async _import(connections) {
    connections = connections.map(withDefaultScheme);

    const profiles = await this._c8ctl.listProfiles();

    const ids = new Set(profiles.map(({ id }) => id));
    const names = new Set(profiles.map(({ name }) => name));

    for (const connection of connections) {
      if (!connection || !connection.id || ids.has(connection.id)) {
        continue;
      }

      const name = getUniqueName(toProfileName(connection.name), names);

      try {
        await this._c8ctl.addProfile(compact(toProfile({ ...connection, name })));

        ids.add(connection.id);
        names.add(name);
      } catch (error) {

        // e.g. a connection without a URL, which earlier versions could save;
        // other errors, e.g. an unwritable `profiles.json`, stop the import
        if (error.code !== 'invalid-input') {
          throw error;
        }

        log.error('failed to import connection', connection.id, error);
      }
    }

    this._known = toMap(connections.filter(connection => connection && connection.id));
  }

  async _save(connections) {

    // the Modeler has not seen the profiles, e.g. as they could not be read
    if (!this._known) {
      return { removed: [], changed: false };
    }

    const profiles = new Map((await this._c8ctl.listProfiles()).map(profile => [ profile.id, profile ]));
    const ids = new Set(connections.map(({ id }) => id));

    const known = new Map(this._known);
    const removed = [];
    const failed = [];

    let changed = false;

    for (const connection of connections) {
      const profile = profiles.get(connection.id);
      const previous = this._known.get(connection.id);

      // unchanged here; a profile removed outside the Modeler, e.g. through
      // the CLI, stays removed
      if (previous && isEqual(previous, connection)) {
        continue;
      }

      changed = true;

      try {
        if (profile) {
          await this._c8ctl.updateProfile(profile.name, toProfileUpdate(connection, previous, profile));
        } else {
          await this._c8ctl.addProfile(compact(toProfile(connection)));
        }

        known.set(connection.id, connection);
      } catch (error) {

        // compared to the previous state again on the next save
        log.error('failed to save connection', connection.id, error);

        failed.push({ name: connection.name, message: error.message });
      }
    }

    for (const id of this._known.keys()) {
      if (ids.has(id)) {
        continue;
      }

      const profile = profiles.get(id);

      try {
        if (profile) {
          changed = true;
          await this._c8ctl.removeProfile(profile.name);
        }

        known.delete(id);
        removed.push(id);
      } catch (error) {
        log.error('failed to remove connection', id, error);

        failed.push({ name: this._known.get(id).name, message: error.message });
      }
    }

    this._known = known;

    if (failed.length) {
      this.emit('save:failed', failed);
    }

    if (changed) {
      this._c8ctl.resetClient();
    }

    return { removed, changed };
  }
}

module.exports = ConnectionProfiles;


/**
 * @param {object} profile - a c8ctl profile summary
 *
 * @returns {object} connection
 */
function toConnection(profile) {
  const {
    id,
    name,
    baseUrl,
    tenantId,
    operateUrl,
    tasklistUrl
  } = profile;

  const targetType = profile.targetType || getTargetType(baseUrl);

  const connection = { id, name, targetType, tenantId, operateUrl, tasklistUrl };

  if (targetType === TARGET_TYPES.CAMUNDA_CLOUD) {
    return compact({
      ...connection,
      camundaCloudClusterUrl: baseUrl,
      camundaCloudClientId: profile.clientId,
      hasClientSecret: profile.hasClientSecret || undefined
    });
  }

  if (profile.authStrategy === AUTH_STRATEGIES.BASIC) {
    return compact({
      ...connection,
      contactPoint: baseUrl,
      authType: AUTH_TYPES.BASIC,
      basicAuthUsername: profile.username,
      hasPassword: profile.hasPassword || undefined
    });
  }

  if (profile.authStrategy === AUTH_STRATEGIES.OAUTH) {
    return compact({
      ...connection,
      contactPoint: baseUrl,
      authType: AUTH_TYPES.OAUTH,
      clientId: profile.clientId,
      oauthURL: profile.oAuthUrl,
      audience: profile.audience,
      scope: profile.scope,
      hasClientSecret: profile.hasClientSecret || undefined
    });
  }

  return compact({
    ...connection,
    contactPoint: baseUrl,
    authType: AUTH_TYPES.NONE
  });
}

/**
 * The profile fields of a connection. A field the connection's
 * authentication uses is present, even if it is empty.
 *
 * @param {object} connection
 *
 * @returns {object} profile
 */
function toProfile(connection) {
  const profile = {
    id: connection.id,
    name: connection.name,
    targetType: isTargetType(connection.targetType) ? connection.targetType : undefined,
    tenantId: blankToUndefined(connection.tenantId),
    operateUrl: blankToUndefined(connection.operateUrl),
    tasklistUrl: blankToUndefined(connection.tasklistUrl)
  };

  if (connection.targetType === TARGET_TYPES.CAMUNDA_CLOUD) {
    return {
      ...profile,
      baseUrl: connection.camundaCloudClusterUrl,
      authStrategy: AUTH_STRATEGIES.OAUTH,
      clientId: blankToUndefined(connection.camundaCloudClientId),
      clientSecret: blankToUndefined(connection.camundaCloudClientSecret),
      oAuthUrl: SAAS_OAUTH_URL
    };
  }

  if (connection.authType === AUTH_TYPES.BASIC) {
    return {
      ...profile,
      baseUrl: connection.contactPoint,
      authStrategy: AUTH_STRATEGIES.BASIC,
      username: blankToUndefined(connection.basicAuthUsername),
      password: blankToUndefined(connection.basicAuthPassword)
    };
  }

  if (connection.authType === AUTH_TYPES.OAUTH) {
    return {
      ...profile,
      baseUrl: connection.contactPoint,
      authStrategy: AUTH_STRATEGIES.OAUTH,
      clientId: blankToUndefined(connection.clientId),
      clientSecret: blankToUndefined(connection.clientSecret),
      oAuthUrl: blankToUndefined(connection.oauthURL),
      audience: blankToUndefined(connection.audience),
      scope: blankToUndefined(connection.scope)
    };
  }

  return {
    ...profile,
    baseUrl: connection.contactPoint,
    authStrategy: AUTH_STRATEGIES.NONE
  };
}

/**
 * The changes the user made to a connection, as a profile update: only the
 * fields that differ from the previous state of the connection, so changes
 * made elsewhere, e.g. through the CLI, and fields the Modeler doesn't show
 * are kept. `null` removes a field.
 *
 * A secret the user entered replaces the stored one. A stored secret is
 * removed if the authentication no longer uses it, or if a field it belongs
 * to changes without a new secret.
 *
 * @param {object} connection
 * @param {object} [previous] - the connection as the Modeler knew it
 * @param {object} profile - the stored profile
 *
 * @returns {object} profile update
 */
function toProfileUpdate(connection, previous, profile) {
  const next = toProfile(connection);
  const before = previous ? toProfile(previous) : {};

  const update = {};

  for (const field of PROFILE_FIELDS) {
    if (!previous || next[field] !== before[field]) {
      update[field] = next[field] === undefined ? null : next[field];
    }
  }

  const merged = { ...profile, ...update };

  const scopeChanged = SECRET_SCOPE_FIELDS.some(
    field => (merged[field] || '') !== (profile[field] || '')
  );

  // from the merged profile, as the CLI may have changed the authentication
  const used = {
    clientSecret: merged.authStrategy === AUTH_STRATEGIES.OAUTH,
    password: merged.authStrategy === AUTH_STRATEGIES.BASIC
  };

  const stored = {
    clientSecret: profile.hasClientSecret,
    password: profile.hasPassword
  };

  for (const field of SECRET_FIELDS) {
    if (next[field] !== undefined) {
      update[field] = next[field];
    } else if (stored[field] && (!used[field] || scopeChanged)) {
      update[field] = null;
    }
  }

  return update;
}

/**
 * A profile name for an imported connection: not empty, and not in the
 * `modeler:` namespace c8ctl reserves.
 */
function toProfileName(name) {
  const MODELER_PREFIX = 'modeler:';

  const profileName = (name || '').startsWith(MODELER_PREFIX) ? name.slice(MODELER_PREFIX.length) : name;

  return profileName && profileName.trim() ? profileName : 'Unnamed connection';
}

function getTargetType(baseUrl) {
  try {
    return new URL(baseUrl).hostname.endsWith('.camunda.io')
      ? TARGET_TYPES.CAMUNDA_CLOUD
      : TARGET_TYPES.SELF_HOSTED;
  } catch (error) {
    return TARGET_TYPES.SELF_HOSTED;
  }
}

function isTargetType(value) {
  return Object.values(TARGET_TYPES).includes(value);
}

/**
 * Versions before the connection manager saved self-managed addresses without
 * a scheme, and the client called them with `http://`.
 *
 * @param {object} [connection]
 *
 * @returns {object|undefined}
 */
function withDefaultScheme(connection) {
  if (
    !connection ||
    connection.targetType !== TARGET_TYPES.SELF_HOSTED ||
    !connection.contactPoint ||
    /^[a-z][a-z\d+.-]*:\/\//i.test(connection.contactPoint)
  ) {
    return connection;
  }

  return { ...connection, contactPoint: `http://${ connection.contactPoint }` };
}

function getUniqueName(name, names) {
  let uniqueName = name;

  for (let index = 2; names.has(uniqueName); index++) {
    uniqueName = `${ name } (${ index })`;
  }

  return uniqueName;
}

function blankToUndefined(value) {
  return value === '' || value === null ? undefined : value;
}

function compact(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([ , value ]) => value !== undefined)
  );
}

function isEqual(object1, object2) {
  const keys1 = Object.keys(object1);
  const keys2 = Object.keys(object2);

  return keys1.length === keys2.length
    && keys1.every(key => object1[key] === object2[key]);
}

function toMap(connections) {
  return new Map(connections.map(connection => [ connection.id, connection ]));
}

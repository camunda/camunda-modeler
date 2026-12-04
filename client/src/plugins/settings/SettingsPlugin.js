/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { useEffect, useState } from 'react';

import { forEach, debounce, map, reduce } from 'min-dash';

import { isEqual, omitBy } from 'lodash';

import { Formik } from 'formik';

import debug from 'debug';

import { Button, Link } from '@camunda/design-system';

import Flags from '../../util/Flags';

import { Modal, Notice } from '../../shared/ui';

import { SettingsForm } from './SettingsForm';

import useBuiltInSettings from './useBuiltInSettings';

import * as css from './SettingsPlugin.css';

const log = debug('Settings');

/**
 * Provides UI for the settings API.
 *
 * @param {Object} props
 * @param {import('../../app/Settings').Settings} props.settings
 *
 * @returns {JSX.Element}
 *
 */
export default function SettingsPlugin(props) {

  const {
    subscribe,
    triggerAction,
    emit,
    _getGlobal
  } = props;

  const [ open, setOpen ] = useState(false);
  const [ showRestartWarning, setShowRestartWarning ] = useState(false);

  const [ settings, _ ] = useState(_getGlobal('settings'));
  const [ schema, setSchema ] = useState();
  const [ values, setValues ] = useState({});
  const [ targetElement, setTargetElement ] = useState(null);

  useBuiltInSettings(settings);

  useEffect(() => {
    const subscription = subscribe('app.settings-open', (options) => {
      if (options?.scrollToEntry) {
        setTargetElement(options.scrollToEntry);
        requestAnimationFrame(() => {
          const element = document.getElementById(options.scrollToEntry);

          if (element) {
            element.scrollIntoView({ behavior: 'auto', block: 'start' });
            element.focus();
          }
        });
      } else {
        setTargetElement(null);
      }
      setOpen(true);
    });

    return () => subscription.cancel();
  }, [ subscribe ]);

  useEffect(() => {
    if (!open) return;

    // Schema is settings metadata e.g. type, default value, etc.
    setSchema(settings.getSchema());
  }, [ open, settings ]);

  useEffect(() => {
    if (!schema) return;

    log('Settings#updateSchema %o', schema);

    const values = settings.get();

    // Setting can specify a flag
    // which will override the setting value if set
    // e.g. "app.disablePlugins": { ..., flag: 'disable-plugins' }
    map(flattenSchema(schema), ({ flag }, key) => {

      const flagValue = Flags.get(flag);

      if (flagValue !== undefined) {
        values[key] = flagValue;
      }
    });

    setValues(values);
  }, [ schema, settings ]);

  // follow changes from elsewhere, e.g. connections as stored after a save
  useEffect(() => {
    if (!schema) return;

    const unsubscribes = Object.keys(flattenSchema(schema)).map(key => settings.subscribe(key, ({ value }) => {
      setValues(values => isEqual(values[key], value) ? values : { ...values, [ key ]: value });
    }));

    return () => unsubscribes.forEach(unsubscribe => unsubscribe());
  }, [ schema, settings ]);

  const handleSave = (data) => {
    const formikValues = fromFormValues(data, schema);

    const changedValues = omitBy(formikValues, (value, key) => isEqual(values[key], value));

    if (!Object.keys(changedValues).length) {
      return;
    }

    const restart = Object.keys(changedValues).some(key => {
      const flatSchema = flattenSchema(schema);
      return flatSchema[key].restartRequired;
    });

    setShowRestartWarning(restart);

    settings.set(changedValues);
    setValues({ ...values, ...changedValues });

    log('Settings#handleSave %o', changedValues);
  };

  const handleRestart = () => {
    triggerAction('restart-modeler');
  };

  const handleClose = () => {
    emit('settings.closed');
    setOpen(false);
  };

  if (!open) {
    return null;
  }

  return (
    <Modal adaptive={ true } onClose={ handleClose }>
      <Modal.Title>Settings</Modal.Title>

      {showRestartWarning &&
        <Notice type="warning">
          Restart the modeler to apply the changes.{ ' ' }
          <Link asChild>
            <button type="button" onClick={ handleRestart }>Restart now.</button>
          </Link>
        </Notice>
      }

      <Modal.Body className={ css.SettingsPlugin }>

        <Formik
          initialValues={ toFormValues(values, schema) }
          enableReinitialize
        >
          <SettingsForm
            schema={ schema }
            onChange={ debounce(handleSave, 200) }
            targetElement={ targetElement }
          />
        </Formik>

      </Modal.Body>
      <Modal.Footer>
        <Button
          variant="secondary"
          type="button"
          onClick={ handleClose }
        >
          Done
        </Button>
      </Modal.Footer>
    </Modal>
  );
}


// helpers

/**
 * Returns a flat dictionary of Formik values.
 *
 * Values submitted by the Formik form are nested based on the dots in field names.
 * Settings API uses dots to group settings, but we want a flat dictionary.
 *
 * @param {Object} formikValues
 * @returns {Object<string, string|number|boolean>}
 */
function flattenFormikValues(formikValues) {

  return reduce(formikValues, (acc, properties, key) => {

    forEach(properties, (value, name) => {
      acc[`${key}.${name}`] = value;
    });

    return acc;

  }, {});
}

/**
 * Returns all schema properties as a flat dictionary.
 * @param {Object} schema
 * @returns {Object<string, Object>}
 */
function flattenSchema(schema) {
  return reduce(schema, (acc, { properties }) => {
    return { ...acc, ...properties };
  }, {});
}

/**
 * Converts nested form values to a flat dictionary of setting values.
 *
 * Reverts {@link toFormValues}. Empty or unparsable numbers become
 * `undefined`, i.e. the setting falls back to its default.
 *
 * Incomplete input such as `-` is reported as empty by the browser,
 * so pausing there temporarily stores the default.
 *
 * @param {Object} formValues
 * @param {Object} schema
 * @returns {Object<string, string|number|boolean>}
 */
function fromFormValues(formValues, schema) {
  const flatValues = flattenFormikValues(formValues);

  map(flattenSchema(schema), ({ type }, key) => {
    if (type !== 'number' || !(key in flatValues)) {
      return;
    }

    const value = flatValues[key];

    if (value === '') {
      flatValues[key] = undefined;

      return;
    }

    const numberValue = Number(value);

    flatValues[key] = Number.isNaN(numberValue) ? undefined : numberValue;
  });

  return flatValues;
}

/**
 * Converts flat setting values to nested form values.
 *
 * Number fields are edited as strings to preserve the raw input,
 * e.g. trailing zeros during decimal entry.
 *
 * @param {Object} flatValues
 * @param {Object} schema
 * @returns {Object}
 */
function toFormValues(flatValues, schema) {
  if (!schema) {
    return unflattenValues(flatValues);
  }

  const formValues = { ...flatValues };

  map(flattenSchema(schema), ({ type }, key) => {
    const value = formValues[key];

    if (type === 'number' && value !== undefined && value !== null) {
      formValues[key] = String(value);
    }
  });

  return unflattenValues(formValues);
}

/**
 * Converts flat dotted keys to nested object structure.
 * e.g. { 'test.checkbox': true } -> { test: { checkbox: true } }
 *
 * @param {Object} flatValues
 * @returns {Object}
 */
const POLLUTION_KEYS = [ '__proto__', 'constructor', 'prototype' ];

function isSafePathPart(part) {
  return POLLUTION_KEYS.indexOf(part) === -1;
}

function unflattenValues(flatValues) {
  const result = {};

  forEach(flatValues, (value, key) => {
    const parts = key.split('.');

    // Skip any key path containing unsafe segments to prevent prototype pollution
    for (let i = 0; i < parts.length; i++) {
      if (!isSafePathPart(parts[i])) {
        return;
      }
    }

    let current = result;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!current[part]) {
        current[part] = {};
      }
      current = current[part];
    }

    const lastPart = parts[parts.length - 1];

    if (isSafePathPart(lastPart)) {
      current[lastPart] = value;
    }
  });

  return result;
}

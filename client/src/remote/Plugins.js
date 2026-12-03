/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { filter } from 'min-dash';

import {
  Modal,
  Overlay,
  Section,
  TextInput,
  ToggleSwitch
} from '../shared/ui';

import {
  WithCache,
  WithCachedState,
  CachedComponent
} from '../app/cached';

import {
  createTab
} from '../app/tabs/EditorTab';

import { Fill } from '../app/slot-fill';

import React, * as ReactExports from 'react';

import * as PropertiesPanel from '@bpmn-io/properties-panel';
import * as Preact from '@bpmn-io/properties-panel/preact';
import PreactCompat, * as PreactCompatExports from '@bpmn-io/properties-panel/preact/compat';
import * as PreactHooks from '@bpmn-io/properties-panel/preact/hooks';
import * as PreactJsxRuntime from '@bpmn-io/properties-panel/preact/jsx-runtime';
import * as BpmnJsPropertiesPanel from 'bpmn-js-properties-panel';
import * as DmnJsPropertiesPanel from 'dmn-js-properties-panel';


const PLUGINS_PROTOCOL = 'app-plugins://';

// lint rules for these types run in the lint worker, never on the main thread
const WORKER_LINT_RULES_TYPES = [
  'lintRules.cloud-bpmn'
];

export default class Plugins {

  constructor(appPlugins) {
    this.appPlugins = appPlugins;
    this.errors = [];

    // registration => name of the plug-in that registered it
    this._registrationNames = new Map();
    this._attributedCount = 0;
  }

  /**
   * Load all plugins by creating either HTML <link> or <script> tag.
   */
  loadAll() {

    const appPlugins = this.getAppPlugins();

    const stylePlugins = filter(appPlugins, appPlugin => appPlugin.style),
          scriptPlugins = filter(appPlugins, appPlugin => appPlugin.script);

    return Promise.resolve()
      .then(() => Promise.all(stylePlugins.map(this._loadStylePlugin)))
      .then(() => Promise.all(scriptPlugins.map(plugin => this._loadScriptPlugin(plugin))));
  }

  /**
   * Binds helpers to the given global.
   */
  bindHelpers(global) {

    // React exports for the client plugins
    global.react = ReactExports;

    global.react.React = React;

    // Camunda Modeler UI components
    global.components = {
      Fill,
      Modal,
      Overlay,
      Section,
      TextInput,
      ToggleSwitch,
      CachedComponent,
      WithCache,
      WithCachedState,
      createTab
    };

    // deprecated helpers
    global.getModelerDirectory = () => {
      throw new Error('not implemented in Camunda Modeler >= 3.0.0');
    };

    global.getPluginsDirectory = () => {
      console.error(
        new Error(
          'The helper getPluginsDirectory() is deprecated and future versions of the app will remove it. ' +
          'Switch to links of the form with <app-plugins://{name}/{path-to-resource}> to refer to bundled plug-in resources.'
        )
      );

      return PLUGINS_PROTOCOL;
    };

    // vendored packages
    const vendor = global.vendor = {};

    // properties panel
    vendor.propertiesPanel = {
      common: PropertiesPanel,
      preact: {
        root: Preact,
        compat: {
          ...PreactCompatExports,
          default: PreactCompat
        },
        hooks: PreactHooks,
        jsxRuntime: PreactJsxRuntime
      },
      bpmn: BpmnJsPropertiesPanel,
      dmn: DmnJsPropertiesPanel
    };

    // plugin helpers report a missing export as an outdated Modeler, so name the real cause
    [ 'carbonReact', 'carbonIconsReact' ].forEach(name => {
      Object.defineProperty(vendor, name, {
        get: () => {
          const plugin = document.currentScript?.dataset.name || 'unknown';

          const message =
            `Plug-in <${ plugin }> uses \`vendor.${ name }\`. ` +
            'Carbon is no longer available to plug-ins, use `camunda-modeler-plugin-helpers/components` ' +
            'or the Camunda Design System (https://github.com/camunda/design-system) instead.';

          console.error(`[plugins] ${ message }`);

          this.errors.push(message);

          return undefined;
        }
      });
    });
  }

  /**
   * Get errors reported while plug-ins were loaded.
   *
   * @returns {string[]}
   */
  getErrors() {
    return this.errors;
  }

  /**
   * Get warnings about plug-ins, e.g. use of deprecated APIs.
   *
   * @returns {string[]}
   */
  getWarnings() {
    const appPlugins = this.getAppPlugins() || [];

    const names = new Set();

    this.getClientPlugins().forEach(registration => {
      if (!WORKER_LINT_RULES_TYPES.includes(registration.type)) {
        return;
      }

      const name = this._registrationNames.get(registration) || 'unknown';

      const appPlugin = appPlugins.find(appPlugin => appPlugin.name === name);

      // plug-ins may register in-process rules for older Camunda Modeler
      // versions, while shipping a lint rules script for this one
      if (appPlugin && appPlugin.lintRules) {
        return;
      }

      names.add(name);
    });

    return Array.from(names).map(name => (
      `Plug-in <${ name }> registers Camunda 8 BPMN lint rules (\`lintRules.cloud-bpmn\`) ` +
      'from its client script. These rules are ignored, as Camunda 8 BPMN is linted in a web worker. ' +
      'Ship them as a separate, DOM-free script and declare it as `lintRules` in the plug-in descriptor.'
    ));
  }

  /**
   * Get the lint rules scripts of plug-ins, to be loaded into the lint worker.
   *
   * @returns { { name: string, script: string }[] }
   */
  getLintRules() {
    return (this.getAppPlugins() || [])
      .filter(appPlugin => appPlugin.lintRules)
      .map(({ name, lintRules }) => ({ name, script: lintRules }));
  }

  /**
   * Get plugins of type.
   *
   * @param {string} type - Plugin type.
   *
   * @returns {Array}
   */
  get(type) {
    return this.getClientPlugins()
      .filter(registration => registration.type === type)
      .map(registration => registration.plugin);
  }

  /**
   * Load style plugin by creating HTML <link> tag.
   *
   * @param {Object} stylePlugin - Style plugin.
   * @param {string} stylePlugin.style - Path to stylesheet.
   */
  _loadStylePlugin(stylePlugin) {
    const { style } = stylePlugin;

    return new Promise(resolve => {
      const styleTag = document.createElement('link');

      styleTag.href = style;
      styleTag.rel = 'stylesheet';
      styleTag.onload = resolve;

      document.head.appendChild(styleTag);
    });
  }

  /**
   * Load script plugin by creating HTML <script> tag.
   *
   * @param {Object} scriptPlugin - Script plugin.
   * @param {string} scriptPlugin.script - Path to script.
   */
  _loadScriptPlugin(scriptPlugin) {
    const { name, script } = scriptPlugin;

    return new Promise(resolve => {
      const scriptTag = document.createElement('script');

      scriptTag.src = script;
      scriptTag.type = 'text/javascript';
      scriptTag.async = false;
      scriptTag.onload = () => {
        this._attributeRegistrations(name);

        resolve();
      };
      scriptTag.dataset.name = name;

      document.head.appendChild(scriptTag);
    });
  }

  /**
   * Attribute registrations made since the last call to the given plug-in.
   *
   * Scripts execute in order and their `load` event fires right after
   * execution, so new registrations stem from the script that just loaded.
   *
   * @param {string} name
   */
  _attributeRegistrations(name) {
    const registrations = this.getClientPlugins();

    registrations.slice(this._attributedCount).forEach(registration => {
      this._registrationNames.set(registration, name);
    });

    this._attributedCount = registrations.length;
  }

  /**
   * Get all previously registered plugins. Plugins can register themselves using:
   * https://github.com/camunda/camunda-modeler-plugin-helpers
   *
   * @returns {Array}
   */
  getClientPlugins() {
    return window.plugins || [];
  }

  getAppPlugins() {
    return this.appPlugins;
  }

}

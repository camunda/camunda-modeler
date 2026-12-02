/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { isString } from 'min-dash';

import createCloudBpmnLinter from './createCloudBpmnLinter';

import LintWorkerClient from './LintWorkerClient';

import PluginRulesLinter from './PluginRulesLinter';

let defaultClient;

let nextLinterId = 0;


/**
 * Lints Camunda 8 BPMN diagrams in a Web Worker, keeping the main thread
 * responsive while (potentially expensive) built-in rules run.
 *
 * Rules contributed by plugins are code living on the main thread; they are
 * evaluated in-process and their results merged. Plugin configuration for
 * built-in rules (e.g. turning a rule off) is plain data and is forwarded to
 * the worker.
 *
 * If the worker cannot be used, linting falls back to running in-process.
 */
export default class WorkerLinter {

  /**
   * @param {Object} [options]
   * @param {Array<Object>} [options.templates=[]] Camunda 8 element templates
   * @param {Array<Object>} [options.plugins=[]] bpmnlint plugins
   * @param {LintWorkerClient} [options.client]
   */
  constructor(options = {}) {
    const {
      templates = [],
      plugins = [],
      client = getDefaultClient()
    } = options;

    this._id = `linter-${ nextLinterId++ }`;

    this._templates = templates;
    this._plugins = plugins;
    this._client = client;

    const {
      localPlugins,
      workerPlugins
    } = splitPlugins(plugins);

    this._workerOptions = {
      templates,
      plugins: workerPlugins
    };

    this._pluginRulesLinter = localPlugins.length ? new PluginRulesLinter({ plugins: localPlugins }) : null;

    this._fallbackLinter = null;
  }

  /**
   * @return {Array<Object>}
   */
  getPlugins() {
    return this._plugins;
  }

  /**
   * @return {Array<Object>}
   */
  getTemplates() {
    return this._templates;
  }

  /**
   * Lint the given contents.
   *
   * @param {string|Object} contents XML or definitions
   *
   * @return {Promise<Array<Object>>}
   */
  async lint(contents) {
    if (!this._client.isDisabled()) {
      try {
        return await this._lintInWorker(contents);
      } catch (error) {
        if (!error.workerFailed) {
          throw error;
        }

        console.warn('lint worker failed, linting in-process', error);
      }
    }

    return this._getFallbackLinter().lint(contents);
  }

  /**
   * Release resources held for this linter.
   */
  destroy() {
    this._client.destroy(this._id);
  }

  async _lintInWorker(contents) {
    const xml = isString(contents) ? contents : await toXML(contents);

    const [
      results,
      pluginResults
    ] = await Promise.all([
      this._client.lint(this._id, this._workerOptions, xml),
      this._pluginRulesLinter ? this._pluginRulesLinter.lint(contents) : []
    ]);

    return [
      ...results,
      ...pluginResults
    ];
  }

  _getFallbackLinter() {
    if (!this._fallbackLinter) {
      this._fallbackLinter = createCloudBpmnLinter({
        templates: this._templates,
        plugins: this._plugins
      });
    }

    return this._fallbackLinter;
  }
}


function getDefaultClient() {
  if (!defaultClient) {
    defaultClient = new LintWorkerClient(
      () => new Worker(new URL('./lint.worker.js', import.meta.url))
    );
  }

  return defaultClient;
}

async function toXML(definitions) {
  const { xml } = await definitions.$model.toXML(definitions);

  return xml;
}

/**
 * Split plugins into rules that must run in-process (the plugin provides
 * their implementation) and configuration that can be forwarded to the
 * worker (applies to built-in rules).
 *
 * @param {Array<Object>} plugins
 *
 * @return { { localPlugins: Array<Object>, workerPlugins: Array<Object> } }
 */
export function splitPlugins(plugins) {
  const localPlugins = [],
        workerPlugins = [];

  plugins.forEach(({ config = {}, resolver }) => {
    const {
      extends: _extends,
      rules = {}
    } = config;

    const localRules = {},
          workerRules = {};

    Object.entries(rules).forEach(([ name, value ]) => {
      if (resolvesRule(resolver, name)) {
        localRules[ name ] = value;
      } else {
        workerRules[ name ] = value;
      }
    });

    if (Object.keys(localRules).length) {
      localPlugins.push({
        config: { rules: localRules },
        resolver
      });
    }

    if (Object.keys(workerRules).length || _extends) {
      workerPlugins.push({
        config: {
          ...(_extends ? { extends: _extends } : {}),
          rules: workerRules
        }
      });
    }
  });

  return {
    localPlugins,
    workerPlugins
  };
}

function resolvesRule(resolver, name) {
  if (!resolver) {
    return false;
  }

  try {
    const { pkg, ruleName } = parseRuleName(name);

    return !!resolver.resolveRule(pkg, ruleName);
  } catch (error) {
    return false;
  }
}

/**
 * Parse a bpmnlint rule name into package and rule name, as bpmnlint does:
 *
 *   {RULE} => bpmnlint
 *   {PKG}/{RULE} => bpmnlint-plugin-{PKG}
 *   bpmnlint-plugin-{PKG}/{RULE} => bpmnlint-plugin-{PKG}
 *   @{SCOPE}/{PKG}/{RULE} => @{SCOPE}/bpmnlint-plugin-{PKG}
 *
 * @param {string} name
 *
 * @return { { pkg: string, ruleName: string } }
 */
export function parseRuleName(name) {
  const match = /^(?:(?:(@[^/]+)\/)?([^@]{1}[^/]*)\/)?([^/]+)$/.exec(name);

  if (!match) {
    throw new Error(`unparseable rule name <${ name }>`);
  }

  const [ , ns, packageName, ruleName ] = match;

  if (!packageName) {
    return { pkg: 'bpmnlint', ruleName };
  }

  return {
    pkg: `${ ns ? ns + '/' : '' }${ prefixPackage(packageName) }`,
    ruleName
  };
}

function prefixPackage(packageName) {
  if (packageName === 'bpmnlint' || packageName.startsWith('bpmnlint-plugin-')) {
    return packageName;
  }

  return `bpmnlint-plugin-${ packageName }`;
}

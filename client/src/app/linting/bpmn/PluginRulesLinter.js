/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { Linter } from '@camunda/linting';


/**
 * Lints with the rules contributed by plugins only, without the built-in
 * rule set.
 *
 * Plugin rules are code that lives on the main thread (registered via
 * `window.plugins`), so they cannot run in the lint worker. Reusing the
 * Camunda linter keeps their reports decorated (message, properties panel
 * entry ids) exactly like before.
 */
export default class PluginRulesLinter extends Linter {

  /**
   * @param {Object} options
   * @param {Array<Object>} options.plugins bpmnlint plugins ({ config, resolver })
   */
  constructor({ plugins }) {
    super({ modeler: 'desktop', type: 'cloud', plugins });

    this._pluginRules = plugins;
  }

  _createConfig() {
    return {
      extends: [],
      rules: this._pluginRules.reduce((rules, { config = {} }) => {
        return { ...rules, ...config.rules };
      }, {})
    };
  }

  async _createResolver() {
    return new NestedResolver(this._pluginRules.map(({ resolver }) => resolver));
  }
}


/**
 * Resolves through the given resolvers, last one first.
 */
class NestedResolver {
  constructor(resolvers) {
    this._resolvers = resolvers.slice().reverse();
  }

  resolveRule(pkg, ruleName) {
    return this._resolve('resolveRule', pkg, ruleName);
  }

  resolveConfig(pkg, configName) {
    return this._resolve('resolveConfig', pkg, configName);
  }

  _resolve(fn, pkg, name) {
    for (const resolver of this._resolvers) {
      try {
        return resolver[ fn ](pkg, name);
      } catch (error) {

        // try next
      }
    }

    throw new Error(`cannot resolve <${ pkg }/${ name }>`);
  }
}

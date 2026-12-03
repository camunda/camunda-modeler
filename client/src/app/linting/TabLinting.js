/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import debug from 'debug';

import VersionMismatchChecker from './VersionMismatchChecker';

const log = debug('TabLinting');

const EMPTY_RESULTS = [];

/**
 * Additional lint sources contribute warnings on top of the content linter's
 * results. Unlike content linting - which is expensive and cached per tab -
 * these are cheap, derived purely from app state, and composed with the
 * content results on read. A change to their inputs (e.g. the connected
 * cluster version) therefore surfaces without re-running the content linter.
 *
 * Each source is a factory: (appState) => (tab) => LintEntry[].
 */
const DEFAULT_ADDITIONAL_SOURCES = [
  VersionMismatchChecker
];

/**
 * Lints tabs with a per-tab linter, built once and reused until disposed.
 *
 * @param {Object} options
 * @param {(tab: Object) => Object|null|Promise<Object|null>} options.createLinter
 * @param {Function[]} [options.additionalSources]
 */
export default class TabLinting {

  constructor({ createLinter, additionalSources = DEFAULT_ADDITIONAL_SOURCES }) {
    this._createLinter = createLinter;
    this._additionalSources = additionalSources;

    this._linters = {};
  }

  /**
   * Lint a tab's contents, or its file contents if none are given.
   *
   * @param {Object} tab
   * @param {any} [contents]
   *
   * @returns {Promise<Object[]>}
   */
  async lint(tab, contents) {
    const linter = await this.getLinter(tab);

    if (!linter) {
      return [];
    }

    log('linting tab', { tabId: tab.id, path: tab.file?.path });

    const results = await linter.lint(contents || tab.file.contents);

    log('linted tab', { tabId: tab.id });

    return results;
  }

  /**
   * Get the (cached) linter for a tab.
   *
   * @param {Object} tab
   *
   * @returns {Promise<Object|null>}
   */
  getLinter(tab) {
    const cached = this._linters[ tab.id ];

    if (cached) {
      return cached;
    }

    log('building linter', { tabId: tab.id, path: tab.file?.path });

    // cache the in-flight promise so concurrent lints share one build
    const linter = Promise.resolve(this._createLinter(tab)).then(linter => {
      log('built linter', { tabId: tab.id });

      return linter;
    });

    this._linters[ tab.id ] = linter;

    return linter;
  }

  /**
   * Drop a tab's linter and release its resources (e.g. lint worker state).
   * The next lint builds a new one.
   *
   * @param {Object} tab
   */
  dispose(tab) {
    const cached = this._linters[ tab.id ];

    delete this._linters[ tab.id ];

    if (!cached) {
      return;
    }

    log('disposed linter', { tabId: tab.id });

    cached.then(linter => {
      if (linter && typeof linter.destroy === 'function') {
        linter.destroy();
      }
    }, () => {});
  }

  /**
   * Compose a tab's content lint results with the additional sources.
   *
   * @param {Object} tab
   * @param {Object[]} [contentResults]
   * @param {Object} appState
   *
   * @returns {Object[]}
   */
  getResults(tab, contentResults = EMPTY_RESULTS, appState) {
    const additionalResults = this._additionalSources.reduce((results, createSource) => {
      return [ ...results, ...createSource(appState)(tab) ];
    }, []);

    if (!additionalResults.length) {
      return contentResults;
    }

    return [ ...contentResults, ...additionalResults ];
  }
}

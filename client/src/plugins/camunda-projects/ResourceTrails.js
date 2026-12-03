/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

/**
 * @typedef { {
 *   path: string,
 *   name: string,
 *   elementId: string,
 *   elementName: string
 * } } Crumb
 */

/**
 * Keeps track of how files were reached via drilldown from linked elements,
 * so we can navigate back to the parent diagram.
 */
export default class ResourceTrails {

  /**
   * @type { Map<string, Crumb[]> }
   */
  _trails = new Map();

  /**
   * Get trail leading to file with given path.
   *
   * @param {string} path
   *
   * @return {Crumb[]}
   */
  get(path) {
    return this._trails.get(path) || [];
  }

  /**
   * Record drilldown from a file into another file.
   *
   * @param { {
   *   from: { path: string, name: string },
   *   to: string,
   *   element: { id: string, name?: string }
   * } } drilldown
   */
  drilldown({ from, to, element }) {
    if (!from || !from.path || from.path === to) {
      return;
    }

    let trail = [
      ...this.get(from.path),
      {
        path: from.path,
        name: from.name,
        elementId: element.id,
        elementName: element.name || element.id
      }
    ];

    // drilling into a file already on the trail moves up the trail
    const index = trail.findIndex(crumb => crumb.path === to);

    if (index !== -1) {
      trail = trail.slice(0, index);
    }

    if (trail.length) {
      this._trails.set(to, trail);
    } else {
      this._trails.delete(to);
    }
  }

  /**
   * Forget trails of files that are not open anymore.
   *
   * @param {string[]} openPaths
   */
  prune(openPaths) {
    for (const path of this._trails.keys()) {
      if (!openPaths.includes(path)) {
        this._trails.delete(path);
      }
    }
  }
}

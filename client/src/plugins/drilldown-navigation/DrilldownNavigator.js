/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const EDITOR_TIMEOUT = 10000;

const METADATA_KEYS = {
  bpmn: 'processes',
  dmn: 'decisions',
  form: 'forms'
};

/**
 * @typedef { import('./modeler/ParentContext').TrailCrumb } TrailCrumb
 * @typedef { import('./modeler/LinkedDrilldown').Link } Link
 *
 * @typedef { {
 *   path: string,
 *   rootId?: string,
 *   entryId?: string
 * } } Location
 *
 * @typedef { {
 *   show: (rootId?: string, entryId?: string) => void,
 *   getLocation: () => { rootId?: string },
 *   setTrail: (trail: TrailCrumb[]) => void,
 *   renderPreview?: (rootId: string, entryId?: string) => SVGElement | null,
 *   linksChanged?: () => void,
 *   whenReady: () => Promise<void>
 * } } Editor
 */

/**
 * Navigates between linked resources (processes, decisions and forms) and
 * keeps track of
 *
 *   - the trail: how the user drilled down into a tab, across files
 *   - the history: where the user has been, to go back and forth
 */
export default class DrilldownNavigator {

  /**
   * @param { {
   *   openFile: (path: string) => Promise<{ id: string } | undefined>
   * } } options
   */
  constructor({ openFile }) {
    this._openFile = openFile;

    this._items = [];
    this._tabs = [];

    /** @type { Map<string, Editor> } */
    this._editors = new Map();

    /** @type { Map<string, Function[]> } */
    this._editorListeners = new Map();

    /** @type { Map<string, TrailCrumb[]> } */
    this._trails = new Map();

    /** @type { Location[] } */
    this._history = [];
    this._historyIndex = -1;

    this._traversing = false;
  }

  /**
   * @param {Object[]} items indexed files
   */
  setItems(items) {
    this._items = items;

    this._editors.forEach(editor => editor.linksChanged && editor.linksChanged());
  }

  /**
   * @param {Object[]} tabs open tabs
   */
  setTabs(tabs) {
    this._tabs = tabs;

    for (const tabId of [ ...this._editors.keys() ]) {
      if (!tabs.find(tab => tab.id === tabId)) {
        this._editors.delete(tabId);
        this._trails.delete(tabId);
      }
    }
  }

  /**
   * @param {string} tabId
   * @param {Editor} editor
   */
  registerEditor(tabId, editor) {
    this._editors.set(tabId, editor);

    editor.setTrail(this.getTrail(tabId));

    (this._editorListeners.get(tabId) || []).forEach(fn => fn(editor));

    this._editorListeners.delete(tabId);
  }

  /**
   * Create the connector a BPMN editor uses to talk to us.
   *
   * @param {string} tabId
   */
  createConnector(tabId) {
    return {
      getTrail: () => this.getTrail(tabId),
      resolveLink: link => this.resolveLink(link),
      openLink: (link, from) => this.openLink(tabId, link, from),
      openCrumb: crumb => this.openCrumb(crumb),
      getPreview: crumb => this.getPreview(crumb),
      rootChanged: rootId => this.locationChanged(tabId, { rootId })
    };
  }

  /**
   * @param {string} tabId
   *
   * @return {TrailCrumb[]}
   */
  getTrail(tabId) {
    return this._trails.get(tabId) || [];
  }

  /**
   * Find the file that defines the linked process, decision or form.
   *
   * @param {Link} link
   *
   * @return { { path: string, fileName: string, name: string } | null }
   */
  resolveLink({ type, id }) {
    const key = METADATA_KEYS[ type ];

    for (const { file, metadata } of this._items) {
      const definition = metadata && metadata.type === type && (metadata[ key ] || []).find(d => d.id === id);

      if (definition) {
        return {
          path: file.path,
          fileName: file.name,
          name: definition.name || definition.id
        };
      }
    }

    return null;
  }

  /**
   * Drill down into a linked resource.
   *
   * @param {string} fromTabId
   * @param {Link} link
   * @param {{ rootId: string, name: string, entryId?: string }[]} from levels
   *   in the current file, the last one containing the linking element
   */
  async openLink(fromTabId, link, from) {
    const target = this.resolveLink(link);

    const fromFile = this._getFile(fromTabId);

    if (!target || !fromFile) {
      return;
    }

    const trail = [
      ...this.getTrail(fromTabId),
      ...from.map(({ rootId, name, entryId }) => ({
        path: fromFile.path,
        fileName: fromFile.name,
        rootId,
        name,
        entryId
      }))
    ];

    const exit = trail[ trail.length - 1 ];

    this._pushHistory({ path: exit.path, rootId: exit.rootId, entryId: exit.entryId });

    const opened = await this._withoutRecording(async () => {
      const tab = await this._openFile(target.path);

      if (!tab) {
        return null;
      }

      const editor = await this._getEditor(tab.id);

      editor.show(link.id);

      return { tab, editor };
    });

    if (!opened) {
      return;
    }

    const { tab, editor } = opened;

    const location = { path: target.path, ...editor.getLocation() };

    // drilling into a level we came from goes back up the trail
    const cycle = trail.findIndex(crumb => crumb.path === location.path && crumb.rootId === location.rootId);

    this._trails.set(tab.id, cycle === -1 ? trail : trail.slice(0, cycle));

    editor.setTrail(this.getTrail(tab.id));

    this._pushHistory(location);
  }

  /**
   * Go up to a level in another file.
   *
   * @param {TrailCrumb} crumb
   */
  async openCrumb(crumb) {
    await this._withoutRecording(() => this._show(crumb));

    this._pushHistory(crumb);
  }

  /**
   * @param {TrailCrumb} crumb
   *
   * @return {SVGElement|null}
   */
  getPreview(crumb) {
    const tab = this._tabs.find(tab => tab.file && tab.file.path === crumb.path);

    const editor = tab && this._editors.get(tab.id);

    return editor && editor.renderPreview ? editor.renderPreview(crumb.rootId, crumb.entryId) : null;
  }

  /**
   * Record that the user navigated within a tab.
   *
   * @param {string} tabId
   * @param { { rootId?: string } } location
   */
  locationChanged(tabId, location) {
    const file = this._getFile(tabId);

    if (!file || !file.path || this._traversing) {
      return;
    }

    this._pushHistory({ path: file.path, ...location });
  }

  canGoBack() {
    return this._historyIndex > 0;
  }

  canGoForward() {
    return this._historyIndex < this._history.length - 1;
  }

  back() {
    return this.canGoBack() && this._go(this._historyIndex - 1);
  }

  forward() {
    return this.canGoForward() && this._go(this._historyIndex + 1);
  }

  async _go(index) {
    this._historyIndex = index;

    await this._withoutRecording(() => this._show(this._history[ index ]));
  }

  async _withoutRecording(fn) {
    this._traversing = true;

    try {
      return await fn();
    } finally {
      this._traversing = false;
    }
  }

  /**
   * @param {Location} location
   */
  async _show({ path, rootId, entryId }) {
    const tab = await this._openFile(path);

    if (!tab) {
      return;
    }

    const editor = await this._getEditor(tab.id);

    editor.show(rootId, entryId);
  }

  /**
   * @param {Location} location
   */
  _pushHistory(location) {
    const current = this._history[ this._historyIndex ];

    if (current && current.path === location.path && current.rootId === location.rootId) {
      this._history[ this._historyIndex ] = { ...current, ...withoutUndefined(location) };

      return;
    }

    this._history = [ ...this._history.slice(0, this._historyIndex + 1), location ];
    this._historyIndex = this._history.length - 1;
  }

  _getFile(tabId) {
    const tab = this._tabs.find(tab => tab.id === tabId);

    return tab && tab.file;
  }

  /**
   * Wait for the editor of a tab to be created and its contents imported.
   *
   * @param {string} tabId
   *
   * @return {Promise<Editor>}
   */
  async _getEditor(tabId) {
    const editor = this._editors.get(tabId) || await new Promise((resolve, reject) => {
      const listeners = this._editorListeners.get(tabId) || [];

      this._editorListeners.set(tabId, [ ...listeners, resolve ]);

      setTimeout(() => reject(new Error(`no editor for tab <${ tabId }>`)), EDITOR_TIMEOUT);
    });

    await editor.whenReady();

    return editor;
  }
}

function withoutUndefined(object) {
  return Object.fromEntries(Object.entries(object).filter(([ _, value ]) => value !== undefined));
}

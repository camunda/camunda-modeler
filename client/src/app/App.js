/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { PureComponent } from 'react';

import debug from 'debug';

import {
  assign,
  debounce,
  forEach,
  groupBy,
  isString,
  map,
  merge,
  reduce
} from 'min-dash';

import EventEmitter from 'events';

import defaultPlugins from '../plugins';

import VersionMismatchChecker from './linting/VersionMismatchChecker';

import executeOnce from './util/executeOnce';

import { WithCache } from './cached';

import { DropZone } from './drop-zone';

import {
  SlotFillRoot
} from './slot-fill';

import PanelContainer from './resizable-container/PanelContainer';

import Panel from './panel/Panel';

import LintingTab from './panel/tabs/linting/LintingTab';
import LogTab from './panel/tabs/log/LogTab';

import { StatusBar } from './status-bar';

import { KeyboardInteractionTrapContext } from '../shared/ui/trap/KeyboardInteractionTrap';

import {
  KeyboardShortcutsModal
} from './modals';

import {
  TabLinks,
  TabContainer,
  Tab,
  Loader
} from './primitives';

import pDefer from 'p-defer';
import pSeries from 'p-series';

import History from './History';

import { PluginsRoot } from './plugins';

import * as css from './App.css';

import Notifications, { NOTIFICATION_TYPES } from './notifications';
import { RecentTabs } from './RecentTabs';
import { EventsContext } from './EventsContext';

const log = debug('App');

export const EMPTY_TAB = {
  id: '__empty',
  type: 'empty'
};

const ENCODING_UTF8 = 'utf8';

const FILTER_ALL_EXTENSIONS = {
  name: 'All Files',
  extensions: [ '*' ]
};

const EMPTY_LINTING_STATE = [];

/**
 * Additional lint sources contribute warnings on top of the content linter's
 * results. Unlike content linting - which is expensive and cached per tab -
 * these are cheap, derived purely from app state, and (re)composed with the
 * stored content results whenever the linting state is read. A change to their
 * inputs (e.g. the connected cluster version) therefore surfaces without
 * re-running the content linter.
 *
 * Each source is a factory: (appState) => (tab) => LintEntry[].
 */
const ADDITIONAL_LINT_SOURCES = [
  VersionMismatchChecker,
  ConfigurationProblems
];

/**
 * Lint source for the configuration problems an editor reported for its tab.
 */
function ConfigurationProblems({ configurationProblems }) {
  return (tab) => configurationProblems[ tab.id ] || [];
}

const INITIAL_STATE = {
  activeTab: EMPTY_TAB,
  dirtyTabs: {},
  unsavedTabs: {},
  recentTabs: [],
  layout: {},
  tabs: [],
  tabGroups: {},
  tabState: {},
  lintingState: {},
  connectionCheckResult: null,
  engineProfiles: {},
  configurationProblems: {},
  logEntries: [],
  notifications: [],
  currentModal: null
};

/**
 * @typedef { {
 *   contents: string,
 *   path?: string
 * } } File
 */

/**
 * @typedef { {
 *   encoding: string,
 *   originalFile: File,
 *   savePath: string,
 *   saveType: string
 * } } SaveFileOptions
 */


/**
 * The main application component, manages tabs, navigation and event routing.
 */
export class App extends PureComponent {

  constructor(props) {
    super(props);

    this.state = {
      ...INITIAL_STATE,
      tabShown: pDefer()
    };

    this.tabComponentCache = {};

    // cache of constructed linters per tab, so we don't rebuild the linter
    // (and re-fetch + re-validate element templates) on every modeling
    // interaction. Invalidated when templates are (re-)loaded.
    this.linterCache = {};

    // TODO(nikku): make state
    this.navigationHistory = new History();

    this.events = new EventEmitter();
    this.eventsContext = {
      subscribe: (event, listener) => {
        this.on(event, listener);
        return {
          cancel: () => this.off(event, listener)
        };
      },
      emit: (event, payload) => this.emitEvent(event, payload),
      getConnectionStatus: (tabId) => {
        return this._connectionStatus?.tab?.id === tabId ? this._connectionStatus : undefined;
      }
    };

    // TODO(nikku): make state
    this.closedTabs = new History();
    this.recentTabs = new RecentTabs({
      setState: value => this.setState({ recentTabs: value }),
      config: this.getGlobal('config'),
      fileSystem: this.getGlobal('fileSystem')
    });

    this.tabRef = React.createRef();

    this.on('connectionManager.connectionStatusChanged',
      this._handleConnectionStatusChanged);
    this.on('connectionManager.connectionCheckStarted', this._handleConnectionCheckStarted);
    this.on('tab.engineProfileChanged',
      this._handleEngineProfileChanged);

    const userPlugins = this.getPlugins('client');

    this.plugins = [
      ...defaultPlugins,
      ...userPlugins
    ];

    // remember the original App#checkFileChanged version
    // for testing purposes
    this.__checkFileChanged = this.checkFileChanged;

    // ensure we do not accidently execute the method recursively
    // cf. https://github.com/camunda/camunda-modeler/issues/1118
    this.checkFileChanged = executeOnce(
      (tab) => this.__checkFileChanged(tab),
      (tab) => tab.id
    );

    if (process.env.NODE_ENV !== 'test') {
      this.workspaceChangedDebounced = debounce(this.workspaceChangedDebounced, 1500);
      this.updateMenu = debounce(this.updateMenu, 50);
      this.resizeTab = debounce(this.resizeTab, 50);
    }

    // window focus / blur drive auto-save and external-change detection. A
    // modal dialog the app itself opened blurs the window while it is up and
    // re-focuses it once dismissed. That focus / blur must NOT be treated as
    // the user leaving or returning to the app from the outside, so we ignore
    // it while one of our dialogs is open.
    this.on('app.blurred', () => {
      if (this.isDialogOpen()) {
        return;
      }

      this.triggerAutoSave();
    });

    this.on('app.focused', () => {
      this.recentTabs.removeMissing();

      if (this.isDialogOpen()) {
        return;
      }

      this.triggerAction('check-file-changed');
    });

    this.currentNotificationId = 0;
  }

  /**
   * Set groups for tabs, replacing the current mapping.
   *
   * @param {Object} tabGroups Map of tab ID to group name
   */
  setTabGroups(tabGroups) {
    this.setState((state) => {
      if (shallowEqual(state.tabGroups, tabGroups)) {
        return null;
      }

      return { tabGroups };
    });
  }

  createDiagram = async (type = 'bpmn') => {

    const {
      tabsProvider
    } = this.props;

    const tab = this.addTab(
      tabsProvider.createTab(type)
    );

    await this.showTab(tab);

    return tab;
  };

  /**
   * Add a tab to the tab list.
   */
  addTab(tab, properties = {}) {

    this.setState((state) => {
      const {
        tabs,
        activeTab
      } = state;

      if (tabs.indexOf(tab) !== -1) {
        throw new Error('tab exists');
      }

      const insertIdx = tabs.indexOf(activeTab) + 1;

      let unsavedState = {};

      if ('unsaved' in properties) {
        unsavedState = this.setUnsaved(tab, properties.unsaved);
      }

      this._onTabOpened(tab);

      return {
        ...unsavedState,
        tabs: [
          ...tabs.slice(0, insertIdx),
          tab,
          ...tabs.slice(insertIdx)
        ]
      };
    });

    return tab;
  }

  /**
   * Navigate shown tabs in given direction.
   */
  navigate(direction) {

    const {
      activeTab,
      tabs
    } = this.state;

    // next tab in line as a fallback to history
    // navigation
    const nextFn = function() {
      return getNextTab(tabs, activeTab, direction);
    };

    const nextActiveTab = this.navigationHistory.navigate(direction, nextFn);

    return this.showTab(nextActiveTab);
  }

  /**
   * Check whether file has changed externally and update accordingly.
   *
   * If the tab has no unsaved changes the diagram is silently refreshed with
   * the external contents. Auto-save keeps a tab's file in sync whenever it is
   * left, so reloading only ever discards contents that are already persisted.
   *
   * If the tab has unsaved changes the user is asked whether to reload
   * (discarding the local changes) or to keep the local changes.
   *
   * @param {Tab} tab
   */
  checkFileChanged = async (tab) => {

    const fileSystem = this.getGlobal('fileSystem');

    const {
      file
    } = tab;

    const tabLastModified = (file || {}).lastModified;

    // skip new file
    if (this.isUnsaved(tab) || typeof tabLastModified === 'undefined') {
      return tab;
    }

    const {
      lastModified
    } = await fileSystem.readFileStats(file);

    // skip unchanged
    if (!(lastModified > tabLastModified)) {
      return tab;
    }

    // if the tab has no unsaved changes we can safely refresh it with the
    // external contents; auto-save keeps the file in sync whenever the tab
    // is left, so this only ever discards contents that are already persisted
    if (!this.isDirty(tab)) {
      const updatedFile = await fileSystem.readFile(file.path);

      return this.reloadTab(tab, updatedFile);
    }

    // the tab has unsaved changes that would be lost on reload; ask the user
    // how to proceed
    const { button } = await this.showDialog(getContentChangedDialog());

    if (button === 'ok') {
      const updatedFile = await fileSystem.readFile(file.path);

      return this.reloadTab(tab, updatedFile);
    } else {
      return this.updateTab(tab, {
        file: {
          ...file,
          lastModified
        }
      }, this.setUnsaved(tab, true));
    }
  };

  /**
   * Reload a tab with the given (externally changed) file contents.
   *
   * An inactive tab keeps its editor state cached (including the last imported
   * XML) while it is in the background. Re-mounting it would restore that stale
   * cache instead of importing the new contents, leaving the diagram unchanged
   * and marked dirty. We drop the cache so the tab re-imports the file when it
   * is re-activated. The active tab stays mounted and re-imports through its
   * regular update cycle, so its (live) cache must not be destroyed.
   *
   * @param {Tab} tab
   * @param {File} file
   *
   * @return {Tab} updated tab
   */
  reloadTab(tab, file) {

    const { activeTab } = this.state;

    if (!activeTab || activeTab.id !== tab.id) {
      this.props.cache.destroy(tab.id);
    }

    return this.updateTab(tab, {
      file
    });
  }

  /**
   * Update the tab with new attributes.
   *
   * @param {Tab} tab
   * @param {Object} newAttrs
   * @param {Object} [newState={}]
   */
  updateTab(tab, newAttrs, newState = {}) {

    if (newAttrs.id && newAttrs.id !== tab.id) {
      throw new Error('must not change tab.id');
    }

    const {
      tabsProvider
    } = this.props;

    let updatedTab = tabsProvider.createTabForFile(tab.file);
    updatedTab.id = tab.id;

    assign(updatedTab, newAttrs);

    this.setState((state) => {

      const {
        activeTab,
        tabs
      } = state;

      // replace in tabs
      const updatedTabs = tabs.map(t => {
        if (t === tab) {
          return updatedTab;
        }

        return t;
      });


      // replace activeTab
      let updatedActiveTab = activeTab;
      if (activeTab.id === updatedTab.id) {
        updatedActiveTab = updatedTab;
      }

      return {
        ...newState,
        activeTab: updatedActiveTab,
        tabs: updatedTabs
      };
    });

    // replace in navigation history
    this.navigationHistory.replace(tab, updatedTab);

    return updatedTab;
  }


  /**
   * Show the tab.
   *
   * Showing a tab is treated as switching to it: the previously active tab is
   * auto-saved. Pass `autoSavePreviousTab: false` when the previous tab must
   * not be saved, e.g. while closing it (its unsaved changes may have been
   * discarded on purpose).
   *
   * @param {Tab} tab
   * @param {Object} [options]
   * @param {boolean} [options.autoSavePreviousTab=true] auto-save the previously
   * active tab
   *
   * @return {Promise<Void>} tab shown promise
   */
  async showTab(tab, options = {}) {

    const {
      autoSavePreviousTab = true
    } = options;

    const {
      activeTab,
      tabShown
    } = this.state;

    if (activeTab === tab) {
      return tabShown.promise;
    }

    const editorDirty = autoSavePreviousTab && await this.commitActiveTabEdits();

    // auto-save the previously active tab when switching (async, non-blocking)
    if (autoSavePreviousTab && this.shouldAutoSave(activeTab, editorDirty)) {

      const contents = await this.getActiveTabContents();

      // asynchronously invoke save
      this.autoSaveWithContents(activeTab, contents).catch(err => {

        // should never happen; auto-save is fail-safe
        this.handleError(err);
      });
    }

    // trigger file changed in background
    tab = await this.checkFileChanged(tab);

    if (!this.isEmptyTab(tab)) {
      const navigationHistory = this.navigationHistory;

      if (navigationHistory.get() !== tab) {
        navigationHistory.push(tab);
      }
    }

    const deferred = pDefer();


    this.setState({
      activeTab: tab,
      Tab: this.getTabComponent(tab),
      tabShown: deferred,
      tabState: {},
      tabLoadingState: 'loading'
    });

    return deferred.promise;
  }

  /**
   * Commit pending edits without closing the editor and return its current dirty state.
   *
   * @return {Promise<boolean>|undefined}
   */
  commitActiveTabEdits() {
    if (this.state.activeTab.type === 'cloud-bpmn') {
      return this.tabRef.current?.triggerAction('commitPendingEdits');
    }
  }

  /**
   * Handle the saving dialog when closing a tab.
   *
   * @param {Tab} tab
   *
   * @return {Promise<boolean>} resolved to true if tab can be safely closed
   */
  saveBeforeClose = async (tab) => {
    const { file } = tab;

    const { name } = file;

    const editorDirty = tab === this.state.activeTab && await this.commitActiveTabEdits();

    // auto-save is suppressed while the close dialog is open (cf.
    // #isDialogOpen), so it can not interfere with the user's save decision
    if (editorDirty || this.isDirty(tab)) {
      const { button } = await this.showCloseFileDialog({ name });

      if (button === 'save') {
        const saved = await this.saveTab(tab);

        if (!saved) {
          return false;
        }
      } else if (button === 'cancel') {
        return false;
      }
    }

    return true;
  };

  /**
   * Close tab.
   *
   * @param {Tab} tab
   *
   * @return {Promise<boolean>} resolved to true if tab is closed
   */
  closeTab = async (tab) => {
    const canClose = await this.saveBeforeClose(tab);

    if (!canClose) {
      return false;
    }

    this.emitEvent('tab.closed', {
      tab
    });

    await this._removeTab(tab);

    this._onTabClosed(tab);

    return true;
  };

  /**
   * Reload modeler.
   *
   * @param {boolean} restart if true, performs a hard app restart instead of a reload
   *
   * @return {Promise<boolean>} resolved to true if modeler is reloaded
   */
  reloadModeler = async (restart) => {
    const dialog = this.getGlobal('dialog');
    const editorDirty = await this.commitActiveTabEdits();
    const hasUnsavedTabs = editorDirty || this.hasUnsavedTabs();

    const reloadFn = restart === true ? this.restart : this.reload;

    if (!hasUnsavedTabs) {
      reloadFn();
      return;
    }

    const { button } = await dialog.showReloadDialog(hasUnsavedTabs);

    if (button === 'save') {
      await this.saveAllTabs();
      reloadFn();

    } else if (button === 'reload') {
      reloadFn();
      return true;
    } else {
      return false;
    }
  };

  hasUnsavedTabs = () => {
    const { tabs } = this.state;
    return tabs.some((tab) => {
      return this.isDirty(tab) || this.isUnsaved(tab);
    });
  };

  reload = async (options) => {
    this.getGlobal('backend').send('app:reload', options);
  };

  restart = async () => {
    this.getGlobal('backend').send('app:restart');
  };

  isEmptyTab = (tab) => {
    return tab === EMPTY_TAB;
  };

  isDirty = (tab) => {
    return !!this.state.dirtyTabs[tab.id];
  };

  isUnsaved = (tab) => {
    const { unsavedTabs } = this.state;
    const { id, file } = tab;

    return unsavedTabs[id] || (file && !file.path);
  };

  async _removeTab(tab) {

    const {
      tabs,
      activeTab,
      openedTabs
    } = this.state;

    const {
      navigationHistory,
      closedTabs,
      recentTabs
    } = this;

    const {
      ...newOpenedTabs
    } = openedTabs;

    delete newOpenedTabs[tab.id];

    delete this.linterCache[tab.id];

    const {
      [ tab.id ]: _removedProfile,
      ...newEngineProfiles
    } = this.state.engineProfiles;

    const newTabs = tabs.filter(t => t !== tab);

    navigationHistory.purge(tab);

    if (!this.isUnsaved(tab)) {
      closedTabs.push(tab);
      recentTabs.push(tab);
    }

    if (activeTab === tab) {

      const tabIdx = tabs.indexOf(tab);

      // open previous tab, if it exists
      const nextActive = (
        navigationHistory.get() ||
        newTabs[tabIdx] ||
        newTabs[tabIdx - 1] ||
        EMPTY_TAB
      );

      // discarded changes must not be auto-saved back to the closing tab
      await this.showTab(nextActive, { autoSavePreviousTab: false });
    }

    // remove from the latest state, as other tabs may report their
    // configuration problems while the next tab is shown
    this.setState(state => {
      const {
        [ tab.id ]: _removedConfigurationProblems,
        ...configurationProblems
      } = state.configurationProblems;

      return { configurationProblems };
    });

    return new Promise((resolve) => {
      this.setState({
        tabs: newTabs,
        openedTabs: newOpenedTabs,
        engineProfiles: newEngineProfiles
      }, () => {
        this.props.cache.destroy(tab.id);
        resolve();
      });
    });
  }

  triggerAutoSave = () => {
    const { activeTab } = this.state;

    activeTab && this.autoSave(activeTab);
  };

  /**
   * Select a tab, de-selecting the previous tab.
   *
   * This method is an alias of {@link App#showTab}, bound to the {@link App} instance.
   */
  selectTab = tab => {
    return this.showTab(tab);
  };

  moveTab = (tab, newIndex) => {
    const {
      tabs
    } = this.state;

    if (!tabs[ newIndex ]) {
      throw new Error('invalid index');
    }

    // remove tab at current index
    const newTabs = tabs.filter(t => t !== tab);

    // add tab at new index
    newTabs.splice(newIndex, 0, tab);

    this.setState({
      tabs: newTabs
    });
  };

  showOpenFilesDialog = async () => {
    const dialog = this.getGlobal('dialog');

    const {
      tabsProvider
    } = this.props;

    const {
      activeTab
    } = this.state;

    const providers = tabsProvider.getProviders();

    const filters = getOpenFilesDialogFilters(providers);

    const filePaths = await dialog.showOpenFilesDialog({
      activeFile: activeTab.file,
      filters
    });

    if (!filePaths.length) {
      return;
    }

    const files = await this.readFileList(filePaths);

    await this.openFiles(files);
  };

  /**
   * Whether a modal dialog opened by the application is currently visible.
   *
   * While a dialog is open the window focus / blur it causes must not be
   * treated as the user leaving or returning to the app from the outside.
   *
   * @returns {boolean}
   */
  isDialogOpen() {
    const dialog = this.getGlobal('dialog');

    return Boolean(dialog.isDialogOpen && dialog.isDialogOpen());
  }

  showCloseFileDialog = (file) => {
    const { name } = file;

    return this.getGlobal('dialog').showCloseFileDialog({ name });
  };

  showSaveFileDialog = (file, options = {}) => {
    const {
      filters,
      title
    } = options;

    return this.getGlobal('dialog').showSaveFileDialog({
      file,
      filters,
      title
    });
  };

  showSaveFileErrorDialog(options) {
    return this.getGlobal('dialog').showSaveFileErrorDialog(options);
  }

  openEmptyFile = async (file) => {
    const {
      tabsProvider
    } = this.props;

    const dialog = this.getGlobal('dialog');

    const { name } = file;

    const fileType = getFileTypeFromExtension(name);

    if (!tabsProvider.hasProvider(fileType)) {
      const providerNames = tabsProvider.getProviderNames();

      await dialog.showOpenFileErrorDialog(getOpenFileErrorDialog({
        name,
        providerNames
      }));

      return;
    }

    const { button } = await dialog.showEmptyFileDialog({
      file,
      type: fileType
    });

    if (button == 'create') {

      let tab = this.addTab(
        tabsProvider.createTabForFile(file),
        { unsaved: true }
      );

      await this.showTab(tab);

      return tab;
    }
  };

  /**
   * Open the given files, optionally passing a file
   * that should be active after the operation.
   *
   * File activation may be disabled by explicitly passing
   * `false` as the activeFile. Otherwise it will either activate
   * the tab corresponding to the activeFile or the last opened tab.
   *
   * @param {Array<File>} files
   * @param {File|boolean} activateFile
   *
   * @return {Array<Tab>} all tabs that could be opened from the given files.
   */
  openFiles = async (files, activateFile) => {

    const {
      tabsProvider
    } = this.props;

    if (!files.length) {
      return [];
    }

    // trim whitespace
    files = files.map(file => {
      const { contents } = file;

      return {
        ...file,
        contents: contents.replace(/(^\s*|\s*$)/g, '')
      };
    });

    // either find existing or create new tab for every given file
    const openedTabs = await this.findOrCreateTabs(files, tabsProvider);

    // unless activation is disabled via activateFile=false,
    // open the tab for the desired file or, if not found,
    // the last opened tab
    if (activateFile !== false) {
      const activeTab = activateFile && openedTabs.find(t => t.file && t.file.path === activateFile.path) || openedTabs[openedTabs.length - 1];

      if (activeTab) {
        await this.showTab(activeTab);
      }
    }

    return openedTabs;
  };

  readFileList = async filePaths => {
    const readOperations = filePaths.map(this.readFileFromPath);

    const rawFiles = await Promise.all(readOperations);

    const files = rawFiles.filter(Boolean);

    return files;
  };

  readFileFromPath = async (filePath) => {

    const fileSystem = this.getGlobal('fileSystem');

    const {
      tabsProvider
    } = this.props;

    const fileType = getFileTypeFromExtension(filePath);

    const provider = tabsProvider.getProvider(fileType);

    const encoding = provider.encoding ? provider.encoding : ENCODING_UTF8;

    let file = null;

    try {
      file = await fileSystem.readFile(filePath, {
        encoding
      });
    } catch (error) {
      if (error.code === 'EISDIR') {
        return this.handleError(new Error(`Cannot open directory: ${filePath}`));
      }

      this.handleError(error);
    }

    return file;
  };

  /**
   * Find existing tabs for given files. If no tab was found for one tab,
   * create a new one.
   * @param {Array<File>} files
   * @param {TabsProvider} tabsProvider
   *
   * @returns {Array<Tab>}
   */
  async findOrCreateTabs(files, tabsProvider) {
    const dialog = this.getGlobal('dialog');

    const openTasks = files.slice().reverse().map((file) => {
      const { name } = file;

      return async () => {
        let tab;

        if (!file.contents.length) {
          tab = await this.openEmptyFile(file);
        } else {
          tab = this.findOpenTab(file);
          if (!tab) {
            const newTab = tabsProvider.createTabForFile(file);
            if (newTab) {
              tab = this.addTab(newTab);
            } else {
              const providerNames = tabsProvider.getProviderNames();

              await dialog.showOpenFileErrorDialog(getOpenFileErrorDialog({
                name,
                providerNames
              }));
            }
          }
        }

        return tab;
      };
    });

    const openResults = await pSeries(openTasks);

    // filter out empty elements
    const openedTabs = openResults.filter(openedTab => openedTab);

    return openedTabs.slice().reverse();
  }

  findOpenTab(file) {

    const {
      tabs
    } = this.state;

    return tabs.find(t => t.file && t.file.path === file.path);
  }

  emit(event, ...args) {
    return this.events.emit(event, ...args);
  }

  on(event, listener) {
    this.events.on(event, listener);
  }

  off(event, listener) {
    this.events.off(event, listener);
  }

  emitWithTab(type, tab, payload) {

    // default to the given tab (typically the active one),
    // but let producers override it via `payload.tab`
    return this.emit(type, {
      tab,
      ...payload
    });
  }

  /**
   * Emit an application event on the shared event bus, enriched with the
   * currently active tab.
   *
   * The event carries the active tab by default; producers may target a
   * different tab by passing `tab` in the payload.
   *
   * This is the public counterpart to `subscribe` (cf. `EventsContext`) and
   * the way components and plug-ins produce events.
   *
   * @param {string} type
   * @param {Object} [payload]
   */
  emitEvent = (type, payload) => {
    return this.emitWithTab(type, this.state.activeTab, payload);
  };

  openTabLinksMenu = (tab, event) => {
    event.preventDefault();

    this.props.onContextMenu('tab', { tabId: tab.id });
  };

  openTabMenu = (event, type, context) => {
    event.preventDefault();

    this.props.onContextMenu(type);
  };

  handleLayoutChanged = (newLayout) => {
    this.setState(({ layout }) => ({
      layout: merge({}, layout, newLayout)
    }));
  };


  /**
   * Mark tab as shown if it's active tab, otherwise ignore.
   *
   * @param {Tab} tab
   */
  handleTabShown = (tab) => {
    if (tab !== this.state.activeTab) {
      return;
    }

    const {
      openedTabs,
      activeTab,
      tabShown
    } = this.state;

    tabShown.resolve();

    this.setState({
      openedTabs: {
        ...openedTabs,
        [activeTab.id]: true
      },
      tabLoadingState: 'shown'
    });
  };

  /**
   * Handle tab error if it is active tab, otherwise ignore.
   *
   * @param {Tab} tab
   * @param {Error} error
   */
  handleTabError = (tab, error) => {
    if (tab !== this.state.activeTab) {
      return;
    }

    this.handleError(error, this.state.activeTab);
  };

  /**
   * Handle tab warning if it is active tab, otherwise ignore.
   *
   * @param {Tab} tab
   * @param {Error|{ message: string }} warning
   */
  handleTabWarning = (tab, warning) => {
    if (tab !== this.state.activeTab) {
      return;
    }

    this.handleWarning(warning, this.state.activeTab);
  };

  /**
   * Handle tab changed if it is active tab, otherwise ignore.
   *
   * @param {Tab} tab
   * @param {Object} properties
   */
  handleTabChanged = (tab, properties = {}) => {
    if (tab !== this.state.activeTab) {
      return;
    }

    const {
      activeTab,
      tabState
    } = this.state;

    let dirtyState = {};

    if ('dirty' in properties) {
      dirtyState = this.setDirty(activeTab, properties.dirty);
    }

    this.setState({
      ...dirtyState,
      tabState: {
        ...tabState,
        ...properties
      }
    });
  };

  lintTab = async (tab, contents) => {
    const linter = await this.getTabLinter(tab);

    let results = [];

    if (linter) {
      if (!contents) {
        contents = tab.file.contents;
      }

      log('linting tab', { tabId: tab.id, path: tab.file?.path });

      results = await linter.lint(contents);

      log('linted tab', { tabId: tab.id });
    }

    this.setLintingState(tab, results);
  };

  /**
   * Get the (cached) linter for a tab, rebuilt only when its templates change.
   *
   * @param {Object} tab
   *
   * @returns {Promise<Object|null>}
   */
  getTabLinter = (tab) => {
    const cached = this.linterCache[ tab.id ];

    if (cached) {
      return cached;
    }

    const { tabsProvider } = this.props;

    const { type } = tab;

    const tabProvider = tabsProvider.getProvider(type);

    const plugins = this.getPlugins(`lintRules.${ type }`);

    log('building linter', { tabId: tab.id, path: tab.file?.path });

    // cache the in-flight promise so concurrent lints (lintTab is often not
    // awaited) share one build instead of each re-validating all templates
    const linterPromise = Promise.resolve(
      tabProvider.getLinter(plugins, tab, this.getConfigForFile)
    ).then((linter) => {
      log('built linter', { tabId: tab.id });

      return linter;
    });

    this.linterCache[ tab.id ] = linterPromise;

    return linterPromise;
  };

  /**
   * Invalidate a tab's cached linter after its element templates changed.
   *
   * The originating editor names its own tab, so invalidation targets exactly
   * the tab whose templates were (re-)set - not merely whichever tab is active.
   * Each tab loads its own, file-scoped templates, so other tabs are
   * unaffected. Re-linting is left to the editor, which triggers it (debounced)
   * through its own linting path - keeping cache ownership here and lint
   * scheduling where the contents live. Runs only on genuine template
   * (re-)loads, never on ordinary modeling interactions.
   *
   * @param {Object} tab
   */
  handleElementTemplatesChanged = (tab) => {
    if (!tab) {
      return;
    }

    log('invalidated linter', { tabId: tab.id });

    delete this.linterCache[ tab.id ];
  };

  /**
   * Record the configuration problems an editor found in its tab; they are
   * composed into the tab's linting state on read (see getLintingState).
   *
   * @param {Object} options
   * @param {Object} options.tab
   * @param {Object[]} options.problems
   */
  handleConfigurationProblemsChanged = ({ tab, problems }) => {
    if (!tab) {
      return;
    }

    this.setState(state => ({
      configurationProblems: {
        ...state.configurationProblems,
        [ tab.id ]: problems
      }
    }));
  };

  _handleConnectionCheckStarted = (connectionStatus) => {
    this._connectionStatus = connectionStatus;
    this.setState({ connectionCheckResult: null });
  };

  _handleConnectionStatusChanged = ({ tab, ...connectionCheckResult }) => {
    this._connectionStatus = { tab, ...connectionCheckResult };

    // The connection feeds the additional lint sources, not the content
    // linter, so updating state is enough - the warning is recomposed on read.
    this.setState({ connectionCheckResult });
  };

  _handleEngineProfileChanged = ({ tab, executionPlatform, executionPlatformVersion }) => {
    if (!tab || !tab.id) {
      return;
    }

    // An engine profile change is a document change, so the editor re-lints its
    // contents on its own - we only record the selected version here, no
    // App-side re-lint needed.
    this.setState(state => ({
      engineProfiles: {
        ...state.engineProfiles,
        [ tab.id ]: { executionPlatform, executionPlatformVersion }
      }
    }));
  };

  getLintingState = (tab) => {
    const contentResults = this.state.lintingState[ tab.id ] || EMPTY_LINTING_STATE;

    const additionalResults = this.getAdditionalLintResults(tab);

    if (!additionalResults.length) {
      return contentResults;
    }

    return [ ...contentResults, ...additionalResults ];
  };

  /**
   * Compose the warnings contributed by the additional lint sources for a tab
   * (see ADDITIONAL_LINT_SOURCES).
   */
  getAdditionalLintResults = (tab) => {
    const appState = {
      connectionCheckResult: this.state.connectionCheckResult,
      engineProfiles: this.state.engineProfiles,
      configurationProblems: this.state.configurationProblems
    };

    return ADDITIONAL_LINT_SOURCES.reduce((results, createSource) => {
      return [ ...results, ...createSource(appState)(tab) ];
    }, []);
  };

  setLintingState = (tab, results) => {
    const { tabs } = this.state;

    // store the raw content lint results; additional sources are composed on
    // read (see getLintingState), so they must not be persisted here
    const lintingState = reduce(tabs, (lintingState, t) => {
      if (t === tab) {
        return lintingState;
      }

      const existing = this.state.lintingState[ t.id ];

      if (!existing) {
        return lintingState;
      }

      return {
        ...lintingState,
        [ t.id ]: existing
      };
    }, {
      [ tab.id ]: results
    });

    this.setState({
      lintingState
    });
  };

  resizeTab = () => {
    const tab = this.tabRef.current;

    return tab.triggerAction('resize');
  };

  setDirty(tab, dirty = true) {
    const { tabs } = this.state;

    const newDirtyTabs = reduce(tabs, (dirtyTabs, t) => {
      if (t === tab) {
        return dirtyTabs;
      }

      return {
        ...dirtyTabs,
        [ t.id ]: this.isDirty(t)
      };
    }, {
      [ tab.id ]: dirty
    });

    return {
      dirtyTabs: newDirtyTabs
    };
  }

  setUnsaved(tab, unsaved = true) {
    const { tabs } = this.state;

    const newUnsavedTabs = reduce(tabs, (unsavedTabs, t) => {
      if (t === tab) {
        return unsavedTabs;
      }

      return {
        ...unsavedTabs,
        [ t.id ]: this.isUnsaved(t)
      };
    }, {
      [ tab.id ]: unsaved
    });

    return {
      unsavedTabs: newUnsavedTabs
    };
  }

  tabSaved(tab, newFile) {

    const {
      tabs
    } = this.state;

    tab.file = newFile;

    const dirtyState = this.setDirty(tab, false);
    const unsavedState = this.setUnsaved(tab, false);

    this.setState({
      tabs: [ ...tabs ],
      ...dirtyState,
      ...unsavedState
    });

    this.emit('tab.saved', { tab });
    this.triggerAction('lint-tab', { tab });

    this._onTabSaved(tab);

    return tab;
  }

  getTabComponent(tab) {

    const type = tab.type;

    if (this.tabComponentCache[type]) {
      return this.tabComponentCache[type];
    }

    const {
      tabsProvider
    } = this.props;

    var tabComponent = tabsProvider.getTabComponent(type) || missingProvider(type);

    Promise.resolve(tabComponent).then((c) => {

      var Tab = c.default || c;

      this.tabComponentCache[type] = Tab;

      if (this.state.activeTab === tab) {
        this.setState({
          Tab
        });
      }
    });

    return (this.tabComponentCache[type] = LoadingTab);
  }

  componentDidMount() {
    const {
      onReady
    } = this.props;

    if (typeof onReady === 'function') {
      onReady();
    }

    this.recentTabs.load();

    this.on('app.activeTabChanged', () => {
      this.closeNotifications();
    });

    this.on('tab.activeSheetChanged', () => {
      this.closeNotifications();
    });
  }

  componentDidUpdate(prevProps, prevState) {

    const {
      activeTab,
      tabs,
      recentTabs,
      tabLoadingState,
      tabState,
      layout
    } = this.state;

    const {
      onTabChanged,
      onTabShown
    } = this.props;

    if (prevState.activeTab !== activeTab) {
      if (typeof onTabChanged === 'function') {
        onTabChanged(activeTab, prevState.activeTab);
      }

      this.emit('app.activeTabChanged', {
        activeTab
      });
    }

    if (tabLoadingState === 'shown' && prevState.tabLoadingState !== 'shown') {
      if (typeof onTabShown === 'function') {
        onTabShown(activeTab);
      }
    }

    if (tabs !== prevState.tabs) {
      this.emit('app.tabsChanged', {
        tabs
      });
    }

    if (recentTabs !== prevState.recentTabs) {
      this.emit('app.recentTabsChanged', {
        recentTabs
      });
    }

    if (layout !== prevState.layout) {
      this.emit('layout.changed', {
        prevLayout: prevState.layout,
        layout
      });
    }

    if (
      activeTab !== prevState.activeTab ||
      tabs !== prevState.tabs ||
      layout !== prevState.layout
    ) {
      this.workspaceChanged();
    }


    if (
      tabState !== prevState.tabState ||
      recentTabs !== prevState.recentTabs ||
      tabs !== prevState.tabs
    ) {
      this.updateMenu(tabState);
    }

    if (layout !== prevState.layout) {
      this.triggerAction('resize');
    }
  }

  componentDidCatch(error, info) {
    this.handleError(error);
  }

  /**
   * Save workspace debounced.
   *
   * @returns {Promise}
   */
  workspaceChangedDebounced = () => {
    return this.workspaceChanged(false);
  };

  /**
   * Save workspace. Debounced by default.
   *
   * @param {boolean} debounce
   *
   * @returns {Promise}
   */
  workspaceChanged = (debounce = true) => {
    if (debounce) {
      return this.workspaceChangedDebounced();
    }

    const {
      onWorkspaceChanged
    } = this.props;

    if (typeof onWorkspaceChanged !== 'function') {
      return;
    }

    const {
      layout,
      tabs,
      activeTab
    } = this.state;

    return onWorkspaceChanged({
      tabs,
      activeTab,
      layout
    });
  };

  /**
   * Propagates errors to parent.
   * @param {Error} error
   * @param {Tab|string} [categoryOrTab]
   */
  handleError = (error, categoryOrTab) => {

    this.emit('app.error-handled', error);

    const {
      onError
    } = this.props;

    return onError(error, categoryOrTab);
  };

  getGlobal = (name) => {
    const {
      globals
    } = this.props;

    if (name in globals) {
      return globals[name];
    }

    throw new Error(`global <${name}> not exposed`);
  };

  /**
   * Propagates warnings to parent.
   * @param {Error|{ message: string }} warning
   * @param {Tab|string} [categoryOrTab]
   */
  handleWarning(warning, categoryOrTab) {
    const {
      onWarning
    } = this.props;

    return onWarning(warning, categoryOrTab);
  }

  /**
   * Open log and add entry.
   *
   * @param {string} message - Message to be logged.
   * @param {string} category - Category of message.
   * @param {string} action - Action to be triggered.
   * @param {boolean} silent - Log without opening the panel.
   */
  logEntry(message, category, action, silent) {

    if (!silent) {
      this.openPanel('log');
    }

    const logEntry = {
      category,
      message
    };

    if (action) {
      assign(logEntry, {
        action
      });
    }

    this.setState((state) => {

      const {
        logEntries
      } = state;

      return {
        logEntries: [
          ...logEntries,
          logEntry
        ]
      };
    });
  }

  /**
   * Display notification.
   *
   * @param {Object} options
   * @param {string} options.title
   * @param {import('react').ReactNode} [options.content]
   * @param {'info'|'success'|'error'|'warning'} [options.type='info']
   * @param {number} [options.duration=4000]
   *
   * @returns {{ update: (options: object) => void, close: () => void }}
   */
  displayNotification({ type = 'info', title, content, duration = 4000 }) {
    const { notifications } = this.state;

    if (!NOTIFICATION_TYPES.includes(type)) {
      throw new Error('Unknown notification type');
    }

    if (!isString(title)) {
      throw new Error('Title should be string');
    }

    const id = this.currentNotificationId++;

    const close = () => {
      this._closeNotification(id);
    };

    const update = newProps => {
      this._updateNotification(id, newProps);
    };

    const notification = {
      content,
      duration,
      id,
      close,
      title,
      type
    };

    this.setState({
      notifications: [
        ...notifications,
        notification
      ]
    });

    return {
      close,
      update
    };
  }

  closeNotifications() {
    this.setState({
      notifications: []
    });
  }

  _updateNotification(id, options) {
    const notifications = this.state.notifications.map(notification => {
      const { id: currentId } = notification;

      return currentId !== id ? notification : { ...notification, ...options };
    });

    this.setState({ notifications });
  }

  _closeNotification(id) {
    const notifications = this.state.notifications.filter(({ id: currentId }) => currentId !== id);

    this.setState({ notifications });
  }

  setLayout(layout) {
    this.setState({
      layout
    });
  }

  /**
   * Asks the user whether to retry the save action.
   * @param {Tab} tab
   * @param {Error} err
   * @param {Function} dialogHandler
   */
  async askForSaveRetry(tab, err, dialogHandler) {
    const { message } = err;

    const {
      name
    } = tab;

    return await this.showSaveFileErrorDialog(dialogHandler({
      message,
      name
    }));
  }

  /**
   * Return contents of active tab.
   *
   * @return {Promise<string>} - tab contents
   */
  getActiveTabContents() {

    if (!this.tabRef.current) {
      throw new Error('no active tab reference');
    }

    return this.tabRef.current.triggerAction('save');
  }

  /**
   * Saves current tab to given location
   *
   * @param {string} options.encoding
   * @param {File} options.originalFile
   * @param {string} options.savePath
   * @param {string} options.saveType
   * @param {string} contents
   *
   * @returns {Promise<File>} saved file.
   */
  async saveTabAsFile(options, contents) {

    const {
      encoding,
      originalFile,
      savePath,
      saveType
    } = options;

    const fileSystem = this.getGlobal('fileSystem');

    const file = await fileSystem.writeFile(savePath, {
      ...originalFile,
      contents
    }, {
      encoding,
      fileType: saveType
    });

    if (originalFile.path !== savePath) {
      await this.migrateConfigForFile(originalFile, file);
    }

    return file;
  }

  /**
   * Migrate configuration for file if file path changed and config exists.
   *
   * @param {File} oldFile - Old file with old path
   * @param {File} newFile - New file with new path
   */
  async migrateConfigForFile(oldFile, newFile) {
    if (!newFile?.path || !oldFile?.path) {
      return;
    }

    const config = this.getGlobal('config');

    const configForFile = await config.getForFile(oldFile);

    if (configForFile && Object.keys(configForFile).length > 0) {
      await config.setForFile(newFile, undefined, configForFile);
    }
  }


  /**
   * Asks the user for file path to save.
   *
   * @param { Tab} tab
   *
   * @param { object } options
   * @param { boolean } [options.saveAs=false]
   *
   * @return { Promise<SaveFileOptions|false> }
   */
  async askForSave(tab, options) {

    const {
      tabsProvider
    } = this.props;

    const {
      file,
      name,
      type: fileType
    } = tab;

    const {
      saveAs
    } = options;

    const provider = tabsProvider.getProvider(fileType);
    const saveType = provider.extensions[0];

    let savePath;

    if (saveAs || this.isUnsaved(tab)) {
      const filters = getSaveFileDialogFilters(provider);

      savePath = await this.showSaveFileDialog(file, {
        filters,
        title: `Save ${ name } as...`
      });
    } else {
      savePath = tab.file.path;
    }

    if (!savePath) {
      return false;
    }

    const encoding = provider.encoding ? provider.encoding : ENCODING_UTF8;

    return {
      encoding,
      originalFile: file,
      savePath,
      saveType
    };

  }

  async saveTab(tab, options) {

    await this.triggerAction('saveTab.start');

    options = options || {};

    // do as long as it was successful or cancelled
    // eslint-disable-next-line no-constant-condition
    while (true) {

      try {

        await this.showTab(tab);

        const saveOptions = await this.askForSave(tab, options);

        if (!saveOptions) {
          return false;
        }

        const contents = await this.getActiveTabContents();

        const savedFile = await this.saveTabAsFile(saveOptions, contents);

        return this.tabSaved(tab, savedFile);
      } catch (err) {

        const { button } = await this.askForSaveRetry(tab, err, getSaveFileErrorDialog);

        if (button !== 'retry') {

          // cancel
          return false;
        }

      }

    }

  }

  /**
   * Check if a tab should be auto-saved.
   *
   * A tab should be auto-saved if it is:
   * - Not an empty tab
   * - Dirty (has unsaved changes)
   * - Previously saved (has a file path)
   *
   * @param {Tab} [tab] - the tab to check
   * @param {boolean} [editorDirty] - dirty state after committing pending edits
   *
   * @returns {boolean} - whether the tab should be auto-saved
   */
  shouldAutoSave(tab, editorDirty) {
    return tab && !this.isEmptyTab(tab) && (editorDirty || this.isDirty(tab)) && !this.isUnsaved(tab);
  }

  /**
   * Auto-save a previously saved tab, if needed.
   *
   * Does NOT prompt the user for a save location.
   *
   * @param {Tab} tab - The tab to auto-save
   *
   * @returns {Promise<Tab|false>} - The saved tab or false if not saved
   */
  async autoSave(tab) {

    if (!this.shouldAutoSave(tab)) {
      return false;
    }

    if (tab !== this.state.activeTab) {
      throw new Error('cannot auto-save non-active tab');
    }

    const contents = await this.getActiveTabContents();

    return this.autoSaveWithContents(tab, contents);
  }

  /**
   * Auto-saves the given tab with contents.
   *
   * Does NOT prompt the user for a save location.
   *
   * TODO(#5995): guard against clobbering external changes. The write below is
   * unconditional, so a dirty tab auto-saved on blur / tab switch can overwrite
   * a file that changed externally in the meantime, before #checkFileChanged
   * gets a chance to run on focus. A follow-up will re-stat the file here and
   * skip the write (leaving the tab dirty) when the on-disk `lastModified` is
   * newer than what we last read, deferring to the focus-time conflict prompt.
   *
   * @param {Tab} tab - the tab to auto-save
   * @param {string} contents - the tab contents
   *
   * @returns {Promise<Tab|false>} - The saved tab or false if not saved
   */
  async autoSaveWithContents(tab, contents) {

    const {
      tabsProvider
    } = this.props;

    const {
      file,
      type: fileType
    } = tab;

    const provider = tabsProvider.getProvider(fileType);
    const saveType = provider.extensions[0];
    const encoding = provider.encoding || ENCODING_UTF8;

    try {
      const savedFile = await this.saveTabAsFile({
        encoding,
        originalFile: file,
        savePath: file.path,
        saveType
      }, contents);

      return this.tabSaved(tab, savedFile);
    } catch (err) {
      this.handleAutoSaveError(tab, err);

      return false;
    }
  }

  /**
   * Handle error during auto-save.
   *
   * @param {Tab} tab - the tab that failed to save
   * @param {Error} err - the error that occurred
   */
  handleAutoSaveError(tab, err) {

    console.error(`failed to auto-save tab ${tab.name}`, err);

    this.displayNotification({
      type: 'error',
      title: 'Auto-save failed',
      content: `Could not auto-save "${tab.name}": ${err.message}`,
      duration: 4000
    });
  }

  saveAllTabs = async () => {

    const {
      activeTab,
      tabs
    } = this.state;

    const editorDirty = await this.commitActiveTabEdits();

    const saveTasks = tabs
      .filter((tab) => {
        return (tab === activeTab && editorDirty) || this.isDirty(tab) || this.isUnsaved(tab);
      }).map((tab) => {
        return () => this.saveTab(tab);
      });

    return pSeries(saveTasks);
  };

  clearLog = () => {
    this.setState({
      logEntries: []
    });
  };

  openPanel = (tab = 'log') => {
    const { layout = {} } = this.state;

    const { panel = {} } = layout;

    this.handleLayoutChanged({
      panel: {
        ...panel,
        open: true,
        tab
      }
    });
  };

  closePanel() {
    const { layout = {} } = this.state;

    const { panel = {} } = layout;

    this.handleLayoutChanged({
      panel: {
        ...panel,
        open: false
      }
    });
  }

  openSidePanel = (tab = 'properties') => {
    const { layout = {} } = this.state;

    const { sidePanel = {} } = layout;

    this.handleLayoutChanged({
      sidePanel: {
        ...sidePanel,
        open: true,
        tab
      }
    });
  };

  closeSidePanel() {
    const { layout = {} } = this.state;

    const { sidePanel = {} } = layout;

    this.handleLayoutChanged({
      sidePanel: {
        ...sidePanel,
        open: false
      }
    });
  }

  closeTabs = (matcher) => {

    const {
      tabs
    } = this.state;

    const allTabs = tabs.slice();

    const closeTasks = allTabs.filter(matcher).map((tab) => {
      return () => this.closeTab(tab);
    });

    return pSeries(closeTasks);
  };

  revealInFileExplorer = (filePath) => {
    return this.getGlobal('dialog').showFileExplorerDialog({ path: filePath });
  };

  copyFilePath = (filePath) => {
    return this.getGlobal('systemClipboard').writeText({ text: filePath });
  };

  reopenLastTab = () => {

    const lastTab = this.closedTabs.pop();

    if (lastTab) {
      this.addTab(lastTab);

      return this.showTab(lastTab);
    }

    return Promise.reject(new Error('no last tab'));
  };

  showShortcuts = () => this.openModal('KEYBOARD_SHORTCUTS');

  /**
   * Update menu with provided state which can include `windowMenu` as well as `editMenu`.
   * Pass a falsy value to use current tab state for the updated menu.
   * @param {object} [options]
   */
  updateMenu = options => {
    if (!options) {
      options = this.state.tabState;
    }

    const { onMenuUpdate } = this.props;

    onMenuUpdate({
      ...options,
      activeTab: this.state.activeTab,
      lastTab: !!this.closedTabs.get(),
      closedTabs: this.state.recentTabs,
      tabs: this.state.tabs
    });
  };

  /**
   * Exports file to given export type.
   *
   * @param {string} options.encoding
   * @param {string} options.exportPath
   * @param {string} options.exportType
   * @param {File} options.originalFile
   */
  async exportAsFile(options) {
    const {
      encoding,
      exportType,
      exportPath,
      originalFile,
    } = options;

    const fileSystem = this.getGlobal('fileSystem');

    try {
      const contents = await this.tabRef.current.triggerAction('export-as', {
        fileType: exportType
      });

      return fileSystem.writeFile(exportPath, {
        ...originalFile,
        contents
      }, {
        encoding,
        fileType: exportType
      });
    } catch (err) {
      this.logEntry(err.message, 'ERROR');
    }
  }

  /**
   * Asks the user for file type to export.
   * @param {Tab} tab
   */
  async askForExportType(tab) {
    const {
      tabsProvider
    } = this.props;

    const {
      file: originalFile,
      name,
      type
    } = tab;

    const provider = tabsProvider.getProvider(type);

    const filters = getExportFileDialogFilters(provider);

    const exportPath = await this.showSaveFileDialog(tab, {
      filters,
      title: `Export ${ name } as...`
    });

    if (!exportPath) {
      return false;
    }

    const exportType = getFileTypeFromExtension(exportPath);

    // handle missing extension / export type as abortion
    // this ensures file export does not fail on Linux,
    // cf. https://github.com/camunda/camunda-modeler/issues/1699
    if (provider.exports && !provider.exports[exportType]) {
      return false;
    }

    const { encoding } = provider.exports && provider.exports[ exportType ] || ENCODING_UTF8;

    return {
      encoding,
      exportPath,
      exportType,
      originalFile
    };
  }

  async exportAs(tab) {

    // do as long as it was successful or cancelled
    const infinite = true;

    while (infinite) {

      try {

        const exportOptions = await this.askForExportType(tab);

        return exportOptions ? await this.exportAsFile(exportOptions) : false;
      } catch (err) {
        console.error('Tab export failed', err);

        const { button } = await this.askForSaveRetry(tab, err, getExportFileErrorDialog);

        if (button !== 'retry') {

          // cancel
          return;
        }

      }

    }

  }

  showDialog(options) {
    return this.getGlobal('dialog').show(options);
  }

  triggerAction = failSafe((action, options = {}) => {

    const {
      activeTab
    } = this.state;


    log('trigger action %s %o', action, options);

    try {

      if (action === 'set-tab-groups') {
        return this.setTabGroups(options);
      }

      if (action === 'lint-tab') {
        const {
          tab,
          contents
        } = options;

        return this.lintTab(tab, contents);
      }

      if (action === 'element-templates-changed') {
        return this.handleElementTemplatesChanged(options.tab);
      }

      if (action === 'configuration-problems-changed') {
        return this.handleConfigurationProblemsChanged(options);
      }

      if (action === 'select-tab') {
        if (options === 'next') {
          this.navigate(1);
        }

        if (options === 'previous') {
          this.navigate(-1);
        }

        return;
      }

      if (action === 'create-bpmn-diagram') {
        return this.createDiagram('bpmn');
      }

      if (action === 'create-dmn-diagram') {
        return this.createDiagram('dmn');
      }

      if (action === 'create-form') {
        return this.createDiagram('form');
      }

      if (action === 'create-cloud-form') {
        return this.createDiagram('cloud-form');
      }

      if (action === 'create-cloud-bpmn-diagram') {
        return this.createDiagram('cloud-bpmn');
      }

      if (action === 'create-cloud-dmn-diagram') {
        return this.createDiagram('cloud-dmn');
      }

      if (action === 'create-diagram') {
        return this.createDiagram(options.type);
      }

      if (action === 'reopen-file') {
        return this.openFiles([ options.file ]);
      }

      if (action === 'open-diagram') {
        const { path } = options;

        if (path) {
          return this.readFileFromPath(path).then(file => file ? this.openFiles([ file ]) : []);
        }

        return this.showOpenFilesDialog();
      }

      if (action === 'save-all') {
        return this.saveAllTabs();
      }

      if (action === 'save-tab') {
        return this.saveTab(options.tab);
      }

      if (action === 'save') {
        return this.saveTab(activeTab);
      }

      if (action === 'save-as') {
        return this.saveTab(activeTab, { saveAs: true });
      }

      if (action === 'window-focused') {
        return this.emit('app.focused');
      }

      if (action === 'window-blurred') {
        return this.emit('app.blurred');
      }

      if (action === 'quit') {
        return this.quit();
      }

      if (action === 'close-all-tabs') {
        return this.closeTabs(t => true);
      }

      if (action === 'close-tab') {
        return this.closeTabs(t => options && t.id === options.tabId);
      }

      if (action === 'close-active-tab') {
        let activeId = this.state.activeTab.id;

        return this.closeTabs(t => t.id === activeId);
      }

      if (action === 'close-other-tabs') {
        let activeId = options && options.tabId || this.state.activeTab.id;

        return this.closeTabs(t => t.id !== activeId);
      }

      if (action === 'reopen-last-tab') {
        return this.reopenLastTab();
      }

      if (action === 'reveal-in-file-explorer') {
        return this.revealInFileExplorer(options.filePath);
      }

      if (action === 'copy-file-path') {
        return this.copyFilePath(options.filePath);
      }

      if (action === 'show-shortcuts') {
        return this.showShortcuts();
      }

      if (action === 'update-menu') {
        return this.updateMenu(options);
      }

      if (action === 'export-as') {
        return this.exportAs(activeTab);
      }

      if (action === 'show-dialog') {
        return this.showDialog(options);
      }

      if (action === 'open-modal') {
        return this.setModal(options);
      }

      if (action === 'close-modal') {
        return this.setModal(null);
      }

      if (action === 'open-external-url') {
        return this.openExternalUrl(options);
      }

      if (action === 'check-file-changed') {
        return this.checkFileChanged(activeTab);
      }

      if (action === 'resize') {
        return this.resizeTab();
      }

      if (action === 'reload-modeler') {
        return this.reloadModeler();
      }

      if (action === 'restart-modeler') {
        return this.reloadModeler(true);
      }

      if (action === 'log') {
        const {
          action,
          category,
          message,
          silent
        } = options;

        return this.logEntry(message, category, action, silent);
      }

      if (action === 'open-log') {
        return this.openPanel('log');
      }

      if (action === 'open-panel') {
        const { tab } = options;

        return this.openPanel(tab);
      }

      if (action === 'close-panel') {
        return this.closePanel();
      }

      if (action === 'display-notification') {
        return this.displayNotification(options);
      }

      if (action === 'emit-event') {
        console.error(
          'The \'emit-event\' action has been removed. ' +
          'Application events are now emitted through the events context. ' +
          'Use the `emit(type, payload)` prop (or `EventsContext#emit`) instead of ' +
          '`triggerAction(\'emit-event\', { type, payload })`. ' +
          'See https://github.com/camunda/camunda-modeler/pull/6106 for details.'
        );

        return;
      }

      if (action === 'toggle-panel') {
        const { panel } = this.state.layout;
        return panel.open ? this.closePanel() : this.openPanel(panel.tab);
      }

      if (action === 'settings-open') {
        return this.emit('app.settings-open', options);
      }

      if (action === 'open-deployment') {
        return this.emitWithTab('app.open-deployment', activeTab);
      }

      if (action === 'open-start-instance') {
        return this.emitWithTab('app.open-start-instance', activeTab);
      }

      if (action === 'open-connection-selector') {
        return this.emitWithTab('app.open-connection-selector', activeTab);
      }

      const tab = this.tabRef.current;

      return tab.triggerAction(action, options);

    } finally {
      log('triggered action %s', action);
    }
  }, this.handleError);

  openExternalUrl(options) {
    this.getGlobal('backend').send('external:open-url', options);
  }

  openModal = modal => this.triggerAction('open-modal', modal);

  closeModal = () => {
    this.updateMenu(this.state.tabState);
    this.triggerAction('close-modal');
  };

  setModal = currentModal => this.setState({ currentModal });

  handleCloseTab = (tab) => {
    this.triggerAction('close-tab', { tabId: tab.id }).catch(console.error);
  };

  handleDrop = async (filePaths = []) => {
    try {
      const files = await this.readFileList(filePaths);

      await this.openFiles(files);
    } catch (error) {
      this.handleError(error);
    }
  };

  _getFilePath = async (file) => {
    const fileSystem = this.getGlobal('fileSystem');
    return fileSystem.getFilePath(file);
  };

  getConfig = (key, ...args) => {
    const { activeTab } = this.state;
    const { file } = activeTab;

    return this.getConfigForFile(key, file, ...args);
  };

  getConfigForFile = (key, file, ...args) => {
    const config = this.getGlobal('config');

    return config.get(key, file, ...args);
  };

  setConfig = (key, ...args) => {
    const config = this.getGlobal('config');

    return config.set(key, ...args);
  };

  getPlugins = type => {
    return this.getGlobal('plugins').get(type);
  };

  async quit() {
    const { tabs } = this.state;

    let canQuit = true;
    for (const tab of tabs) {
      canQuit = await this.saveBeforeClose(tab);

      if (!canQuit) {
        break;
      }
    }

    try {
      await this.workspaceChanged(false);
    } catch (error) {
      log('workspace saved error', error);
    }

    return canQuit;
  }

  composeAction = (...args) => {

    const actionName = args[0];

    this.__actionCache = this.__actionCache || {};

    const cachedAction = this.__actionCache[actionName];

    if (cachedAction) {
      const lastArgs = cachedAction.args;

      const changed = lastArgs.length !== args.length || lastArgs.find((arg, idx) => {
        return arg !== args[idx];
      });

      if (!changed) {
        return cachedAction.fn;
      }

      if (process.env.NODE_ENV === 'development') {
        console.warn('re-defining App#composeAction args', args);
      }
    }

    const fn = async (event) => {
      await this.triggerAction(...args);
    };

    this.__actionCache[actionName] = { fn, args };

    return fn;
  };

  _onTabOpened(tab) {
    if (!this.isUnsaved(tab)) {
      const {
        file,
        type
      } = tab;

      this.getGlobal('backend').send('file-context:file-opened', file.path, {
        processor: getProcessor(type)
      });
    }
  }

  _onTabClosed(tab) {
    if (!this.isUnsaved(tab)) {
      const { file } = tab;

      this.getGlobal('backend').send('file-context:file-closed', file.path);
    }
  }

  _onTabSaved(tab) {
    const {
      file,
      type
    } = tab;

    this.getGlobal('backend').send('file-context:file-updated', file.path, {
      processor: getProcessor(type)
    });
  }

  render() {

    const {
      tabs,
      tabGroups,
      activeTab,
      layout,
      logEntries
    } = this.state;

    const isDirty = (tab) => {
      return this.isUnsaved(tab) || this.isDirty(tab);
    };

    const Tab = this.getTabComponent(activeTab);

    return (
      <DropZone
        getFilePath={ this._getFilePath }
        onDrop={ this.handleDrop }
      >

        <div className={ css.App }>

          <EventsContext.Provider value={ this.eventsContext }>

            <KeyboardInteractionTrapContext.Provider value={ this.triggerAction }>

              <SlotFillRoot>

                <div className="tabs">
                  <TabLinks
                    tabs={ tabs }
                    tabGroups={ tabGroups }
                    isDirty={ isDirty }
                    activeTab={ activeTab }
                    config={ this.getGlobal('config') }
                    getTabIcon={ this._getTabIcon }
                    onSelect={ this.selectTab }
                    onMoveTab={ this.moveTab }
                    onContextMenu={ this.openTabLinksMenu }
                    onClose={ this.handleCloseTab }
                    placeholder={ tabs.length ? false : {
                      label: 'Welcome',
                      title: 'Welcome Screen'
                    } }
                    draggable
                  />

                  <TabContainer className="main">
                    {
                      <Tab
                        key={ activeTab.id }
                        tab={ activeTab }
                        layout={ layout }
                        linting={ this.getLintingState(activeTab) }
                        onChanged={ this.handleTabChanged }
                        onError={ this.handleTabError }
                        onWarning={ this.handleTabWarning }
                        onShown={ this.handleTabShown }
                        onLayoutChanged={ this.handleLayoutChanged }
                        onContextMenu={ this.openTabMenu }
                        onAction={ this.triggerAction }
                        emit={ this.emitEvent }
                        onModal={ this.openModal }
                        onUpdateMenu={ this.updateMenu }
                        getConfig={ this.getConfig }
                        setConfig={ this.setConfig }
                        getPlugins={ this.getPlugins }
                        ref={ this.tabRef }
                        settings={ this.getGlobal('settings') }
                        backend={ this.getGlobal('backend') }
                        config={ this.getGlobal('config') }
                        deployment={ this.getGlobal('deployment') }
                        startInstance={ this.getGlobal('startInstance') }
                        zeebeApi={ this.getGlobal('zeebeAPI') }
                      />
                    }
                  </TabContainer>
                </div>

                <PanelContainer
                  layout={ layout }
                  onLayoutChanged={ this.handleLayoutChanged }>
                  <Panel
                    layout={ layout }
                    onLayoutChanged={ this.handleLayoutChanged }
                    onUpdateMenu={ this.updateMenu } />

                  <LogTab
                    layout={ layout }
                    entries={ logEntries }
                    onClear={ this.clearLog }
                    onAction={ this.triggerAction } />

                  <LintingTab
                    layout={ layout }
                    linting={ this.getLintingState(activeTab) }
                    onAction={ this.triggerAction } />
                </PanelContainer>

                <StatusBar />

                <PluginsRoot
                  app={ this }
                  plugins={ this.plugins }
                />

              </SlotFillRoot>

              { this.state.currentModal === 'KEYBOARD_SHORTCUTS' ?
                <KeyboardShortcutsModal
                  getGlobal={ this.getGlobal }
                  onClose={ this.closeModal }
                /> : null }

            </KeyboardInteractionTrapContext.Provider>

          </EventsContext.Provider>

        </div>

        <Notifications notifications={ this.state.notifications } />

      </DropZone>
    );
  }

  _getNewFileItems = () => {

    // TODO: make this configurable
    let items = [];

    const providers = this.props.tabsProvider.getProviders();

    forEach(providers, provider => {
      const entries = provider.getNewFileMenu && provider.getNewFileMenu();

      if (!entries || !entries.length) {
        return;
      }

      items = [
        ...items,
        ...entries.map(entry => {
          return {
            text: entry.label,
            group: entry.group,
            icon: provider.getIcon(),
            onClick: () => this.triggerAction(entry.action, entry.options)
          };
        })
      ];

    });

    const groupedItems = map(groupBy(items, 'group'), (group, key) => {
      return {
        items: group,
        key,
        label: key
      };
    });

    return groupedItems;
  };

  _getTabIcon = (tab) => {
    const {
      tabsProvider
    } = this.props;

    const {
      type
    } = tab;

    return tabsProvider.getTabIcon(type);
  };
}


function missingProvider(providerType) {
  class MissingProviderTab extends PureComponent {

    componentDidMount() {
      this.props.onShown(this.props.tab);
    }

    render() {
      return (
        <Tab key="missing-provider">
          <span>
            Cannot open tab: no provider for { providerType }.
          </span>
        </Tab>
      );
    }
  }

  return MissingProviderTab;
}

class LoadingTab extends PureComponent {

  triggerAction() {}

  render() {
    return (
      <Tab key="loading">
        <Loader />
      </Tab>
    );
  }

}

function getNextTab(tabs, activeTab, direction) {
  let nextIdx = tabs.indexOf(activeTab) + direction;

  if (nextIdx === -1) {
    nextIdx = tabs.length - 1;
  }

  if (nextIdx === tabs.length) {
    nextIdx = 0;
  }

  return tabs[nextIdx];
}

export default WithCache(App);

// helpers //////////

export function getOpenFileErrorDialog(options) {
  const {
    name,
    providerNames
  } = options;

  // format provider names as string
  const providerNamesString = providerNames.reduce((string, providerName, index) => {
    const isFirst = index === 0,
          isLast = index === providerNames.length - 1;

    let seperator = '';

    if (isLast && !isFirst) {
      seperator = ' or ';
    } else if (!isFirst) {
      seperator = ', ';
    }

    return `${ string }${ seperator }${ providerName }`;
  }, '');

  return {
    message: 'Unable to open file.',
    detail: `"${ name }" is not a ${ providerNamesString } file.`
  };
}

function getSaveFileErrorDialog(options) {
  const {
    message,
    name
  } = options;

  return {
    buttons: [
      { id: 'cancel', label: 'Cancel' },
      { id: 'retry', label: `Save ${ name } as...` }
    ],
    message: [
      `${ name } could not be saved.`,
      '',
      'Error:',
      message
    ].join('\n'),
    title: 'Save Error'
  };
}

function getExportFileErrorDialog(options) {
  const {
    message,
    name
  } = options;

  return {
    buttons: [
      { id: 'cancel', label: 'Cancel' },
      { id: 'retry', label: `Export ${ name } as...` }
    ],
    message: [
      `${ name } could not be exported.`,
      '',
      'Error:',
      message
    ].join('\n'),
    title: 'Export Error'
  };
}


function getFileTypeFromExtension(filePath) {
  return filePath.split('.').pop();
}

function getContentChangedDialog() {
  return {
    title: 'File changed',
    message: 'The file has been changed externally.\nWould you like to reload it?',
    type: 'question',
    buttons: [
      { id: 'ok', label: 'Reload' },
      { id: 'cancel', label: 'Cancel' }
    ]
  };
}

function getOpenFilesDialogFilters(providers) {
  const allSupportedFilter = {
    name: 'All Supported',
    extensions: []
  };

  const filtersByName = new Map();

  forEach(providers, provider => {
    const {
      extensions,
      name
    } = provider;

    if (!extensions) {
      return;
    }

    allSupportedFilter.extensions = [
      ...allSupportedFilter.extensions,
      ...extensions
    ];

    const existingFilter = filtersByName.get(name);

    if (existingFilter) {
      existingFilter.extensions = Array.from(new Set([
        ...existingFilter.extensions,
        ...extensions
      ]));
    } else {
      filtersByName.set(name, {
        name,
        extensions: [ ...extensions ]
      });
    }
  });

  // remove duplicates, sort alphabetically
  allSupportedFilter.extensions = allSupportedFilter.extensions
    .reduce((extensions, extension) => {
      if (extensions.includes(extension)) {
        return extensions;
      } else {
        return [
          ...extensions,
          extension
        ];
      }
    }, [])
    .sort();

  let filters = Array.from(filtersByName.values());

  // sort alphabetically
  filters = filters.sort((a, b) => {
    if (a.name < b.name) {
      return -1;
    }

    if (a.name > b.name) {
      return 1;
    }

    return 0;
  });

  return [
    allSupportedFilter,
    ...filters,
    FILTER_ALL_EXTENSIONS
  ];
}

function getSaveFileDialogFilters(provider) {
  const {
    extensions,
    name
  } = provider;

  return [ {
    name,
    extensions
  }, FILTER_ALL_EXTENSIONS ];
}

function getExportFileDialogFilters(provider) {
  const filters = [];

  forEach(provider.exports, (exports) => {
    const {
      extensions,
      name
    } = exports;

    filters.push({
      name,
      extensions
    });
  });

  return filters;
}


function failSafe(fn, errorHandler) {

  return async (...args) => {

    try {
      return await fn(...args);
    } catch (error) {
      errorHandler(error);
    }
  };
}

function getProcessor(type) {
  if (type === 'cloud-bpmn') {
    return 'bpmn';
  }

  if (type === 'cloud-dmn') {
    return 'dmn';
  }

  if (type === 'cloud-form') {
    return 'form';
  }

  return null;
}

function shallowEqual(a, b) {
  if (a === b) {
    return true;
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);

  if (keysA.length !== keysB.length) {
    return false;
  }

  return keysA.every(key => a[ key ] === b[ key ]);
}

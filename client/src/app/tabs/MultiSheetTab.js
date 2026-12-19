/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React from 'react';

import {
  TabContainer
} from '../primitives';

import {
  WithCache,
  WithCachedState,
  CachedComponent
} from '../cached';

import * as css from './MultiSheetTab.css';
import { Fill } from '../slot-fill';


export class MultiSheetTab extends CachedComponent {

  constructor(props) {
    super(props);

    this.editorRef = React.createRef();

    let { sheets } = this.getCached();

    if (!sheets) {
      sheets = this.getDefaultSheets();

      this.setCached({
        sheets,
        activeSheet: sheets[0]
      });
    }
  }

  /**
   * React to current sheet provider reporting
   * changed sheets.
   */
  sheetsChanged = (newSheets, newActiveSheet) => {
    let {
      activeSheet,
      sheets
    } = this.getCached();

    if (!sheets) {
      sheets = [];
    }

    const provider = activeSheet?.provider;

    if (!provider) {
      return;
    }

    const wiredNewSheets = newSheets.map(newSheet => {
      return {
        ...newSheet,
        provider
      };
    });

    sheets = sheets
      .filter(sheet => sheet.provider !== provider)
      .concat(wiredNewSheets)
      .map(t => ({ ...t, order: t.order || 0 }))
      .sort((a, b) => a.order - b.order);

    if (newActiveSheet) {
      activeSheet = sheets.find(s => s.id === newActiveSheet.id);
    }

    this.setCached({
      sheets,
      activeSheet
    });
  };

  handleChanged = (newState = {}) => {
    const {
      onChanged,
      tab
    } = this.props;

    const dirty = this.isDirty(newState);

    onChanged(tab, {
      ...newState,
      dirty
    });
  };

  handleError = (error) => {
    const {
      onError,
      tab
    } = this.props;

    onError(tab, error);
  };

  handleWarning = (warning) => {
    const {
      onWarning,
      tab
    } = this.props;

    onWarning(tab, warning);
  };

  /**
   * Check wether or not tab is dirty.
   *
   * @param {Object} state - Editor state.
   *
   * @returns {boolean}
   */
  isDirty(state = {}) {
    const { dirty } = state;

    if (dirty) {
      return true;
    }

    const { xml } = this.props;

    const { lastXML } = this.getCached();

    if (!lastXML) {
      return false;
    }

    return isXMLChange(lastXML, xml);
  }

  async showImportErrorDialog(error) {
    const {
      onAction,
      tab
    } = this.props;

    const {
      name,
      type
    } = tab;

    const allowGenerate = isMissingDiagramError(error) &&
      (type === 'bpmn' || type === 'cloud-bpmn');

    const { button } = (await onAction('show-dialog', getErrorDialog({
      error,
      name,
      type,
      allowGenerate
    }))) || {};

    if (button === 'ask-in-forum') {
      onAction('open-external-url', {
        url: 'https://forum.camunda.io/c/bpmn-modeling/'
      });

      return false;
    }

    if (button === 'generate-diagram') {
      return this.generateDiagram();
    }

    return false;
  }

  async generateDiagram() {
    try {
      const { layoutProcess } = await import('bpmn-auto-layout');

      const xml = await this.editorRef.current.getXML();

      const layoutedXml = await layoutProcess(xml);

      const {
        sheets
      } = this.getCached();

      const editorSheet = sheets && sheets.find(sheet => !sheet.provider.isFallback);

      this.handleContentUpdated(layoutedXml);

      if (editorSheet) {
        this.setCached({
          activeSheet: editorSheet
        });

        this.props.emit('tab.activeSheetChanged', {
          activeSheet: editorSheet
        });
      }

      return true;
    } catch (err) {
      this.props.onAction('display-notification', {
        type: 'warning',
        title: 'Diagram could not be generated',
        content: (err && err.message) || String(err),
        duration: 10000
      });

      return false;
    }
  }

  handleImport = (error, warnings) => {

    if (warnings && warnings.length) {
      warnings.forEach(warning => {
        this.handleWarning(warning);
      });

      if (!error) {
        this.displayImportWarningsNotification(warnings);
      }
    }

    if (error) {
      this.openFallback();

      this.showImportErrorDialog(error);

      this.handleError(error);
    }
  };

  displayImportWarningsNotification(warnings) {
    this.props.onAction('display-notification', {
      type: 'warning',
      title: `Imported with ${warnings.length} warning${warnings.length !== 1 ? 's' : ''}`,
      content: 'See further details in the log.',
      duration: 0
    });
  }

  /**
   * Open fallback sheet if provided.
   */
  openFallback() {

    let {
      sheets
    } = this.getCached();

    if (!sheets) {
      sheets = this.getDefaultSheets();
    }

    const fallback = sheets.find(sheet => {
      const {
        provider
      } = sheet;

      return provider.isFallback;
    });

    if (fallback) {
      this.setCached({
        activeSheet: fallback
      });
    }
  }

  handleContentUpdated = xml => {
    this.setCached({
      lastXML: xml
    });
  };

  handleContextMenu = (event, context) => {

    const {
      activeSheet
    } = this.getCached();

    const {
      onContextMenu
    } = this.props;

    if (typeof onContextMenu === 'function') {
      onContextMenu(event, activeSheet.type, context);
    }

  };

  handleLayoutChanged = (newLayout) => {
    const {
      onLayoutChanged
    } = this.props;

    onLayoutChanged(newLayout);
  };

  triggerAction = async (action, options) => {

    const editor = this.editorRef.current;

    if (action === 'save') {
      const xml = await editor.getXML();

      this.setCached({
        lastXML: xml
      });

      return xml;
    } else if (action === 'export-as') {
      const { fileType } = options;

      return await editor.exportAs(fileType);
    }

    return editor.triggerAction(action, options);
  };

  switchSheet = async (sheet) => {
    const {
      activeSheet
    } = this.getCached();

    if (sheet === activeSheet) {
      return;
    }

    if (sheet.provider === activeSheet.provider) {
      return this.setCached({
        activeSheet: sheet
      });
    }

    const editor = this.editorRef.current;

    editor.commitPendingEdits?.();

    const xml = await editor.getXML();

    this.setCached({
      activeSheet: sheet,
      lastXML: xml
    });

    this.props.emit('tab.activeSheetChanged', {
      activeSheet: sheet
    });
  };

  getDefaultSheets = () => {
    const {
      providers
    } = this.props;

    return providers.map((provider) => {

      const {
        defaultName,
        type
      } = provider;

      return {
        id: type,
        name: defaultName,
        isDefault: true,
        provider,
        type
      };
    });
  };

  componentDidUpdate(prevProps) {
    const { xml } = this.props;

    if (isXMLChange(prevProps.xml, xml)) {
      this.setCached({
        lastXML: xml
      });
    }
  }

  isUnsaved = (tab) => {
    const { file } = tab;

    return file && !file.path;
  };

  onAction = (action, options) => {
    const {
      onAction,
      tab
    } = this.props;

    if (action === 'close-tab') {
      return onAction('close-tab', { tabId: tab.id });
    }

    if (action === 'lint-tab') {
      const { contents } = options;

      return onAction('lint-tab', {
        contents,
        tab
      });
    }

    if (action === 'element-templates-changed') {
      return onAction('element-templates-changed', {
        ...options,
        tab
      });
    }

    return onAction(action, options);
  };

  render() {
    let {
      activeSheet,
      sheets,
      lastXML
    } = this.getCached();

    let {
      id,
      xml,
      layout,
      tab
    } = this.props;

    if (!sheets) {
      sheets = this.getDefaultSheets();
    }

    if (!activeSheet) {
      activeSheet = sheets[0];
    }

    const Editor = activeSheet.provider.editor;

    const isNew = this.isUnsaved(tab);

    return (
      <div className={ css.MultiSheetTab }>
        <TabContainer className="content tab">
          <Editor
            ref={ this.editorRef }
            file={ tab.file }
            id={ `${id}-${activeSheet.provider.type}` }
            tabId={ id }
            xml={ lastXML || xml }
            isNew={ isNew }
            layout={ layout }
            activeSheet={ activeSheet }
            onSheetsChanged={ this.sheetsChanged }
            onContextMenu={ this.handleContextMenu }
            onAction={ this.onAction }
            emit={ this.props.emit }
            onChanged={ this.handleChanged }
            onContentUpdated={ this.handleContentUpdated }
            onError={ this.handleError }
            onImport={ this.handleImport }
            onLayoutChanged={ this.handleLayoutChanged }
            onModal={ this.props.onModal }
            onUpdateMenu={ this.props.onUpdateMenu }
            getConfig={ this.props.getConfig }
            setConfig={ this.props.setConfig }
            getPlugins={ this.props.getPlugins }
            onWarning={ this.handleWarning }
            linting={ this.props.linting }
            settings={ this.props.settings }
            backend={ this.props.backend }
            config={ this.props.config }
            deployment={ this.props.deployment }
            startInstance={ this.props.startInstance }
            zeebeApi={ this.props.zeebeApi }
          />
        </TabContainer>

        <SheetSwitch
          sheets={ sheets }
          activeSheet={ activeSheet }
          onSelect={ this.switchSheet }
        />

      </div>
    );
  }

}

export default WithCache(WithCachedState(MultiSheetTab));


function SheetSwitch(props) {
  const {
    sheets,
    activeSheet,
    onSelect
  } = props;

  if (sheets.length < 2) {
    return null;
  }

  const fallbackProvider = sheets.map(sheet => sheet.provider)
    .find(provider => provider.isFallback);
  const isFallback = activeSheet.provider === fallbackProvider;
  const switchSheet = () => onSelect(sheets.find(sheet => sheet !== activeSheet));

  return (
    <Fill slot="status-bar__file" group="0_sheet">
      <button
        className={ `btn${ isFallback ? ' btn--active' : '' }` }
        onClick={ switchSheet }
        title={ `Toggle ${fallbackProvider.defaultName}` }
      >
        { fallbackProvider.defaultName }
      </button>
    </Fill>
  );
}


// helper //////////

function getErrorDialog({
  error,
  name,
  type,
  allowGenerate
}) {
  const buttons = [];

  if (allowGenerate) {
    buttons.push({
      id: 'generate-diagram',
      label: 'Generate diagram'
    });
  }

  buttons.push(
    { id: 'close', label: 'Close' }, { id: 'ask-in-forum', label: 'Ask in Forum' }
  );

  const detail = [
    error.message,
    '',
    'It seems that "' + name + '" is not a valid ' + type.toUpperCase() + ' diagram.',
    '',
    allowGenerate
      ? 'You can generate the diagram layout automatically, or post this error with your diagram in our forum for help.'
      : 'Post this error with your diagram in our forum for help.'
  ].join('\n');

  return {
    type: 'error',
    title: 'Import Error',
    message: 'Import Error',
    buttons,
    cancelId: allowGenerate ? 1 : 0,
    detail
  };
}

function isMissingDiagramError(error) {
  return /no diagram to display/i.test(error && error.message || '');
}

function isXMLChange(prevXML, xml) {
  return prevXML !== xml;
}

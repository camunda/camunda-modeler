/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { expect } from 'chai';
import * as sinon from 'sinon';

import React, { createRef } from 'react';

import { render, screen, waitFor } from '@testing-library/react';

import { MultiSheetTab } from '../MultiSheetTab';

import {
  Cache,
  WithCachedState
} from '../../cached';

import { SlotFillRoot, Slot } from '../../slot-fill';

import {
  Editor as DefaultEditor,
  providers as defaultProviders,
  tab as defaultTab
} from './mocks';

const { spy } = sinon;


describe('<MultiSheetTab>', function() {

  it('should render', function() {
    const {
      instance
    } = renderTab();

    expect(instance).to.exist;
  });


  describe('xml prop', function() {

    it('update lastXML if xml prop changed (update)', function() {

      // given
      const {
        instance,
        rerender
      } = renderTab({
        xml: 'foo'
      });

      const xml = 'bar';

      // when
      rerender({ xml });

      // then
      const { lastXML } = instance.getCached();

      expect(lastXML).to.equal(xml);
    });

  });


  describe('#handleImport', function() {

    const error = new Error('error');
    const warnings = [ 'warning', 'warning' ];

    it('should import without errors', function() {

      // given
      const errorSpy = spy(),
            warningSpy = spy();

      const {
        instance
      } = renderTab({
        onError: errorSpy,
        onWarning: warningSpy
      });

      // when
      instance.handleImport();

      // then
      expect(errorSpy).not.to.have.been.called;
      expect(warningSpy).not.to.have.been.called;
    });


    it('should import with warnings', function() {

      // given
      const errorSpy = spy(),
            warningSpy = spy();

      const {
        instance
      } = renderTab({
        onError: errorSpy,
        onWarning: warningSpy
      });

      // when
      instance.handleImport(null, warnings);

      // then
      expect(errorSpy).not.to.have.been.called;
      expect(warningSpy).to.have.been.calledTwice;
      expect(warningSpy.alwaysCalledWith(defaultTab, 'warning')).to.be.true;
    });


    it('should show notification when imported with warnings', function() {

      // given
      const actionSpy = spy();
      const {
        instance
      } = renderTab({ onAction: actionSpy });

      // when
      instance.handleImport(null, warnings);

      // then
      expect(actionSpy).to.have.been.calledOnceWith('display-notification');
    });


    it('should import with error', function() {

      // given
      const errorSpy = spy(),
            warningSpy = spy();

      const {
        instance
      } = renderTab({
        onError: errorSpy,
        onWarning: warningSpy
      });

      const showImportErrorDialogSpy = spy(instance, 'showImportErrorDialog');

      // when
      instance.handleImport(error);

      // then
      expect(errorSpy).to.have.been.calledWith(defaultTab, error);
      expect(warningSpy).not.to.have.been.called;
      expect(showImportErrorDialogSpy).to.have.been.called;
    });


    it('should import with error and warnings', function() {

      // given
      const errorSpy = spy(),
            warningSpy = spy();

      const {
        instance
      } = renderTab({
        onError: errorSpy,
        onWarning: warningSpy
      });

      const showImportErrorDialogSpy = spy(instance, 'showImportErrorDialog');
      const displayWarningsNotificationSpy = spy(instance, 'displayImportWarningsNotification');

      // when
      instance.handleImport(error, warnings);

      // then
      expect(errorSpy).to.have.been.calledWith(defaultTab, error);

      expect(warningSpy).to.have.been.calledTwice;
      expect(warningSpy.alwaysCalledWith(defaultTab, 'warning')).to.be.true;

      expect(showImportErrorDialogSpy).to.have.been.called;
      expect(displayWarningsNotificationSpy).not.to.have.been.called;
    });

  });


  describe('#showImportErrorDialog', function() {

    it('should open', function() {

      // given
      const actionSpy = spy();

      const {
        instance
      } = renderTab({
        onAction: actionSpy
      });

      // when
      instance.showImportErrorDialog(new Error('error'));

      // then
      expect(actionSpy).to.have.been.called;
    });


    it('should open forum', async function() {

      // given
      const actionSpy = spy(action => {
        if (action === 'show-dialog') {
          return {
            button: 'ask-in-forum'
          };
        }
      });

      const {
        instance
      } = renderTab({
        onAction: actionSpy
      });

      // when
      await instance.showImportErrorDialog(new Error('error'));

      // then
      expect(actionSpy).to.have.been.calledTwice;
    });


    it('should open fallback on error', async function() {

      // given
      const {
        instance
      } = renderTab();

      // when
      instance.handleImport(new Error('error'));

      // then
      await waitFor(() => {
        const { activeSheet } = instance.getCached();
        expect(activeSheet.id).to.equal('fallback');
      });
    });

  });


  describe('generate diagram on missing diagram error', function() {

    const missingDiagramError = new Error('no diagram to display');

    const bpmnTab = {
      ...defaultTab,
      type: 'bpmn'
    };

    const cloudBpmnTab = {
      ...defaultTab,
      type: 'cloud-bpmn'
    };

    const noDIXML = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
      'id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">' +
      '<process id="Process_1" isExecutable="false">' +
      '<startEvent id="StartEvent_1"/>' +
      '</process>' +
      '</definitions>';

    function dialogOptions(actionSpy) {
      return actionSpy.args
        .map(([ action, options ]) => ({ action, options }))
        .find(({ action }) => action === 'show-dialog').options;
    }

    it('should include generate button for missing diagram error on bpmn tabs', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({ onAction: actionSpy, tab: bpmnTab });

      // when
      instance.showImportErrorDialog(missingDiagramError);

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons.map(({ id }) => id)).to.eql([
        'generate-diagram',
        'close',
        'ask-in-forum'
      ]);
    });


    it('should include generate button for missing diagram error on cloud-bpmn tabs', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({ onAction: actionSpy, tab: cloudBpmnTab });

      // when
      instance.showImportErrorDialog(missingDiagramError);

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons.map(({ id }) => id)).to.eql([
        'generate-diagram',
        'close',
        'ask-in-forum'
      ]);
    });


    it('should cancel with the close button when generate is offered', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({ onAction: actionSpy, tab: bpmnTab });

      // when
      instance.showImportErrorDialog(missingDiagramError);

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons[options.cancelId].id).to.eql('close');
    });


    it('should cancel with the close button when generate is not offered', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({ onAction: actionSpy, tab: bpmnTab });

      // when
      instance.showImportErrorDialog(new Error('error'));

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons[options.cancelId].id).to.eql('close');
    });


    it('should NOT include generate button for generic errors', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({ onAction: actionSpy, tab: bpmnTab });

      // when
      instance.showImportErrorDialog(new Error('error'));

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons.map(({ id }) => id)).to.eql([
        'close',
        'ask-in-forum'
      ]);
    });


    it('should NOT include generate button for non-bpmn tabs', function() {

      // given
      const actionSpy = spy(() => ({ button: 'close' }));
      const { instance } = renderTab({
        onAction: actionSpy,
        tab: { ...defaultTab, type: 'dmn' }
      });

      // when
      instance.showImportErrorDialog(missingDiagramError);

      // then
      const options = dialogOptions(actionSpy);
      expect(options.buttons.map(({ id }) => id)).to.eql([
        'close',
        'ask-in-forum'
      ]);
    });


    it('should generate diagram and switch back to editor sheet', async function() {

      // given
      const actionSpy = spy((action) => {
        if (action === 'show-dialog') {
          return { button: 'generate-diagram' };
        }
      });

      const errorSpy = spy();

      const { instance } = renderTab({
        onAction: actionSpy,
        onError: errorSpy,
        tab: bpmnTab
      });

      instance.openFallback();

      await waitFor(() => {
        expect(instance.getCached().activeSheet.id).to.equal('fallback');
      });

      instance.editorRef.current.setXML(noDIXML);

      // when
      await instance.showImportErrorDialog(missingDiagramError);

      // then
      await waitFor(() => {
        const cached = instance.getCached();
        expect(cached.activeSheet.id).to.equal('editor');
        expect(cached.lastXML).to.contain('bpmndi');
      });
      expect(errorSpy).not.to.have.been.called;
    });


    it('should report error when diagram generation fails', async function() {

      // given
      const actionSpy = spy((action) => {
        if (action === 'show-dialog') {
          return { button: 'generate-diagram' };
        }
      });

      const errorSpy = spy();

      const { instance } = renderTab({
        onAction: actionSpy,
        onError: errorSpy,
        tab: bpmnTab
      });

      instance.editorRef.current.setXML('not valid xml');

      // when
      const generated = await instance.showImportErrorDialog(missingDiagramError);

      // then
      expect(generated).to.be.false;
      expect(actionSpy).to.have.been.calledWith('display-notification', sinon.match({
        type: 'warning'
      }));
    });

  });


  describe('#openFallback', function() {

    it('should open fallback', async function() {

      // given
      const {
        instance
      } = renderTab();

      // when
      instance.openFallback();

      // then
      await waitFor(() => {
        const { activeSheet } = instance.getCached();
        expect(activeSheet.id).to.equal('fallback');
      });
    });


    it('should open fallback on error during first mount', async function() {

      // given
      class BrokenEditor extends DefaultEditor {
        constructor(props) {
          super(props);
        }

        componentDidMount() {
          this.props.onImport(new Error('error'));
        }
      }

      const providers = [ {
        type: 'default',
        editor: BrokenEditor,
        defaultName: 'Default'
      }, {
        type: 'fallback',
        editor: DefaultEditor,
        defaultName: 'Fallback',
        isFallback: true
      } ];

      // when
      const { instance } = renderTab({ providers });

      // then
      await waitFor(() => {
        const { activeSheet } = instance.getCached();
        expect(activeSheet.id).to.equal('fallback');
      });
    });

  });

  describe('#sheetsChanged', function() {

    it('should order sheets', function() {

      // given
      const {
        instance
      } = renderTab();

      const sheets = [
        { id: '2', order: -1 },
        { id: '3', order: 0 },
        { id: '1', order: -2 },
        { id: '4', order: 1 },
      ];

      // when
      instance.sheetsChanged(sheets);

      // then
      expectSheetOrder(instance.getCached().sheets, [
        '1',
        '2',
        '3',
        '4'
      ]);
    });

  });


  describe('#isUnsaved', function() {

    it('should be unsaved', function() {

      // given
      const {
        instance
      } = renderTab();

      // when
      const isUnSaved = instance.isUnsaved(defaultTab);

      // then
      expect(isUnSaved).to.be.true;
    });

  });


  describe('#switchSheet', function() {

    it('should emit tab.activeSheetChanged when sheet is changed', async function() {

      // given
      const emitEventSpy = sinon.spy();
      const { instance } = renderTab({
        emit: emitEventSpy,
        providers: [ {
          type: 'foo',
          editor: DefaultEditor,
          defaultName: 'Foo'
        }, {
          type: 'bar',
          editor: DefaultEditor,
          defaultName: 'Bar',
          isFallback: true
        } ]
      });
      const { sheets } = instance.getCached();

      // when
      await instance.switchSheet(sheets[1]);

      // then
      expect(emitEventSpy).to.have.been.calledOnce;
      expect(emitEventSpy.args).to.eql([
        [ 'tab.activeSheetChanged', { activeSheet: sheets[1] } ]
      ]);
    });
  });


  describe('dirty state', function() {

    let instance;

    const INITIAL_XML = '<foo></foo>';

    beforeEach(function() {
      const cache = new Cache();

      cache.add('editor', {
        cached: {
          lastXML: INITIAL_XML
        }
      });

      ({ instance } = renderTab({
        xml: INITIAL_XML,
        cache,
        providers: [ {
          type: 'foo',
          editor: DefaultEditor,
          defaultName: 'Foo'
        }, {
          type: 'bar',
          editor: DefaultEditor,
          defaultName: 'Bar',
          isFallback: true
        } ]
      }));
    });


    it('should NOT be dirty initially', function() {

      // when
      const dirty = instance.isDirty();

      // then
      expect(dirty).to.be.false;
    });


    it('should NOT be dirty on switch sheet', async function() {

      // given
      const { sheets } = instance.getCached();

      // make sure editor returns same XML
      instance.editorRef.current.setXML(INITIAL_XML);

      // when
      await instance.switchSheet(sheets[1]);

      // then
      expect(instance.isDirty()).to.be.false;
    });


    it('should be dirty on switch sheet', async function() {

      // given
      const { sheets } = instance.getCached();

      // make sure editor returns NOT same XML
      instance.editorRef.current.setXML(`${INITIAL_XML}-bar`);

      // when
      await instance.switchSheet(sheets[1]);

      // then
      await waitFor(() => {
        expect(instance.isDirty()).to.be.true;
      });
    });


    it('should be dirty after new content is given', async function() {

      // when
      await instance.handleContentUpdated(`${INITIAL_XML}-bar`);

      // then
      await waitFor(() => {
        expect(instance.isDirty()).to.be.true;
      });
    });


    it('should not be dirty after same content is given', async function() {

      // when
      await instance.handleContentUpdated(INITIAL_XML);

      // then
      expect(instance.isDirty()).to.be.false;
    });

  });


  describe('#onAction', function() {

    it('should propagate action', async function() {

      // given
      const onAction = sinon.spy();

      const {
        instance
      } = renderTab({
        onAction
      });

      // when
      await instance.onAction('foo');

      // then
      expect(onAction).to.have.been.calledWith('foo');
    });


    it('should handle close-tab action', async function() {

      // given
      const onAction = sinon.spy();

      const {
        instance
      } = renderTab({
        onAction
      });

      // when
      await instance.onAction('close-tab');

      // then
      expect(onAction).to.have.been.calledWith('close-tab', { tabId: instance.props.tab.id });
    });


    it('should handle lint-tab action', async function() {

      // given
      const onAction = sinon.spy();

      const {
        instance
      } = renderTab({
        onAction
      });

      // when
      await instance.onAction('lint-tab', { contents: 'FOO' });

      // then
      expect(onAction).to.have.been.calledWith('lint-tab', {
        contents: 'FOO',
        tab: instance.props.tab
      });
    });


    it('should inject tab into element-templates-changed action', async function() {

      // given
      const onAction = sinon.spy();

      const {
        instance
      } = renderTab({
        onAction
      });

      // when
      await instance.onAction('element-templates-changed');

      // then
      expect(onAction).to.have.been.calledWith('element-templates-changed', {
        tab: instance.props.tab
      });
    });


    it('should preserve options on element-templates-changed action', async function() {

      // given
      const onAction = sinon.spy();

      const {
        instance
      } = renderTab({
        onAction
      });

      // when
      await instance.onAction('element-templates-changed', { foo: 'bar' });

      // then
      expect(onAction).to.have.been.calledWith('element-templates-changed', {
        foo: 'bar',
        tab: instance.props.tab
      });
    });

  });


  describe('SheetSwitch', function() {

    it('should display sheet switch for more than one sheet', function() {

      // given
      renderTab({ providers: defaultProviders });

      // then
      const sheetSwitchButton = screen.queryByRole('button');

      expect(sheetSwitchButton).to.exist;
    });


    it('should NOT display sheet switch when there is only one sheet', function() {

      // given
      renderTab({ providers: [ defaultProviders[0] ] });

      // then
      const sheetSwitchButton = screen.queryByRole('button');

      expect(sheetSwitchButton).to.be.null;
    });
  });

});


// helpers //////////////////////////////

function noop() {}

const TestTab = WithCachedState(MultiSheetTab);

function renderTab(options = {}) {
  const {
    id,
    cache,
    xml,
    tab,
    layout,
    onChanged,
    onError,
    onWarning,
    onShown,
    onLayoutChanged,
    onContextMenu,
    onAction,
    emit,
    providers
  } = options;

  const tabRef = createRef();

  const renderResult = render(
    <SlotFillRoot>
      <Slot name="status-bar__file" />
      <TestTab
        ref={ tabRef }
        id={ id || 'editor' }
        tab={ tab || defaultTab }
        xml={ xml }
        onChanged={ onChanged || noop }
        onError={ onError || noop }
        onWarning={ onWarning || noop }
        onShown={ onShown || noop }
        onLayoutChanged={ onLayoutChanged || noop }
        onContextMenu={ onContextMenu || noop }
        onAction={ onAction || noop }
        emit={ emit || noop }
        providers={ providers || defaultProviders }
        cache={ cache || new Cache() }
        layout={ layout || {
          minimap: {
            open: false
          },
          propertiesPanel: {
            open: true
          }
        } }
      />
    </SlotFillRoot>
  );

  const instance = tabRef.current;

  const rerender = (newOptions) => {
    const mergedOptions = { ...options, ...newOptions };

    renderResult.rerender(
      <SlotFillRoot>
        <Slot name="status-bar__file" />
        <TestTab
          ref={ tabRef }
          id={ mergedOptions.id || 'editor' }
          tab={ mergedOptions.tab || defaultTab }
          xml={ mergedOptions.xml }
          onChanged={ mergedOptions.onChanged || noop }
          onError={ mergedOptions.onError || noop }
          onWarning={ mergedOptions.onWarning || noop }
          onShown={ mergedOptions.onShown || noop }
          onLayoutChanged={ mergedOptions.onLayoutChanged || noop }
          onContextMenu={ mergedOptions.onContextMenu || noop }
          onAction={ mergedOptions.onAction || noop }
          emit={ mergedOptions.emit || noop }
          providers={ mergedOptions.providers || defaultProviders }
          cache={ mergedOptions.cache || new Cache() }
          layout={ mergedOptions.layout || {
            minimap: {
              open: false
            },
            propertiesPanel: {
              open: true
            }
          } }
        />
      </SlotFillRoot>
    );
  };

  return {
    instance,
    ...renderResult,
    rerender
  };
}

function expectSheetOrder(sheets, expectedOrder) {
  sheets.forEach((sheet, index) => {
    expect(sheet.id === expectedOrder[ index ]);
  });
}

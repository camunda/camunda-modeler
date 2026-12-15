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

import EventEmitter from 'events';

import { act, waitFor, fireEvent, getByRole } from '@testing-library/react';

import { find } from 'min-dash';

import { Cache } from '../../../cached';

import {
  BpmnEditor,
  DEFAULT_ENGINE_PROFILE
} from '../BpmnEditor';

import BpmnModeler from 'test/mocks/bpmn-js/Modeler';

import diagramXML from './diagram.bpmn';

import engineProfileXML from '../../__tests__/EngineProfile.cloud.bpmn';
import noEngineProfileXML from '../../__tests__/EngineProfile.vanilla.bpmn';
import unknownEngineProfileXML from '../../__tests__/EngineProfile.unknown.bpmn';
import missingPatchEngineProfileXML from '../../__tests__/EngineProfile.missing-patch.cloud.bpmn';
import patchEngineProfileXML from '../../__tests__/EngineProfile.patch.cloud.bpmn';
import namespaceEngineProfileXML from '../../__tests__/EngineProfile.namespace.cloud.bpmn';

import applyDefaultTemplates from '../../bpmn-shared/modeler/features/apply-default-templates/applyDefaultTemplates';

import FeelPlayground from '../modeler/features/feel-playground/FeelPlayground';

import {
  getCanvasEntries,
  getCopyCutPasteEntries,
  getDiagramFindEntries,
  getSelectionEntries,
  getToolEntries,
  getUndoRedoEntries
} from '../../getEditMenu';

import Metadata from '../../../../util/Metadata';

import renderEditorHelper from '../../../__tests__/helpers/renderEditor';
import { Deployment, StartInstance, ZeebeAPI } from '../../../__tests__/mocks';

const { spy } = sinon;

describe('cloud-bpmn - <BpmnEditor>', function() {

  it('should render', async function() {
    const { instance } = await renderEditor(diagramXML);

    expect(instance).to.exist;
  });


  describe('caching behavior', function() {

    let createSpy;

    beforeEach(function() {
      createSpy = sinon.spy(BpmnEditor, 'createCachedState');
    });

    afterEach(function() {
      createSpy.restore();
    });


    it('should create modeler if not cached', async function() {

      // when
      const { instance } = await renderEditor(diagramXML);

      // then
      const {
        modeler
      } = instance.getCached();

      expect(modeler).to.exist;
      expect(createSpy).to.have.been.calledOnce;
    });


    it('should use cached modeler', async function() {

      // given
      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler()
        },
        __destroy: () => {}
      });

      // when
      await renderEditor(diagramXML, {
        id: 'editor',
        cache
      });

      // then
      expect(createSpy).not.to.have.been.called;
    });


  });


  describe('plugins', function() {

    it('should accept plugins', async function() {

      // given
      const additionalModule = {
        __init__: [ 'foo' ],
        foo: [ 'type', noop ]
      };

      const additionalModulePlatform = {
        __init__: [ 'platfoo' ],
        platfoo: [ 'type', noop ]
      };

      const additionalModuleCloud = {
        __init__: [ 'cloudfoo' ],
        cloudfoo: [ 'type', noop ]
      };

      const moddleExtension = {
        name: 'bar',
        uri: 'http://bar',
        prefix: 'bar',
        xml: {
          tagAlias: 'lowerCase'
        },
        types: []
      };

      const moddleExtensionPlatform = {
        name: 'platbar',
        uri: 'http://platbar',
        prefix: 'platbar',
        xml: {
          tagAlias: 'lowerCase'
        },
        types: []
      };

      const moddleExtensionCloud = {
        name: 'cloudbar',
        uri: 'http://cloudbar',
        prefix: 'cloudbar',
        xml: {
          tagAlias: 'lowerCase'
        },
        types: []
      };

      // when
      const { instance } = await renderEditor(diagramXML, {
        getPlugins(type) {
          switch (type) {
          case 'bpmn.modeler.additionalModules':
            return [ additionalModule ];
          case 'bpmn.platform.modeler.additionalModules':
            return [ additionalModulePlatform ];
          case 'bpmn.cloud.modeler.additionalModules':
            return [ additionalModuleCloud ];
          case 'bpmn.modeler.moddleExtension':
            return [ moddleExtension ];
          case 'bpmn.platform.modeler.moddleExtension':
            return [ moddleExtensionPlatform ];
          case 'bpmn.cloud.modeler.moddleExtension':
            return [ moddleExtensionCloud ];
          }

          return [];
        }
      });

      // then
      const { modeler } = instance.getCached();

      expect(modeler.options.additionalModules).to.include(additionalModule);
      expect(modeler.options.additionalModules).to.not.include(additionalModulePlatform);
      expect(modeler.options.additionalModules).to.include(additionalModuleCloud);

      expect(modeler.options.moddleExtensions).to.include({
        bar: moddleExtension,
        cloudbar: moddleExtensionCloud,
      });

      expect(modeler.options.moddleExtensions).to.not.have.property('platbar');

    });

  });


  it('should handle invalid moddle extensions', async function() {

    // given
    const onErrorSpy = sinon.spy();

    const unnamedModdleExtension = {};

    const circularModdleExtension = {};
    circularModdleExtension.name = circularModdleExtension;

    const settings = {
      get: noop,
      register: noop,
      subscribe: noop
    };

    const props = {
      getPlugins(type) {
        switch (type) {
        case 'bpmn.modeler.moddleExtension':
          return [
            unnamedModdleExtension,
            circularModdleExtension
          ];
        }

        return [];
      },
      onError: onErrorSpy,
      onAction: noop,
      emit: noop,
      settings
    };

    // then
    expect(() => BpmnEditor.createCachedState(props)).to.not.throw();
    expect(onErrorSpy).to.be.calledOnce;
  });


  it('#getModeler', async function() {

    // given
    const { instance } = await renderEditor(diagramXML);

    // when
    const modeler = instance.getModeler();

    // then
    expect(modeler).to.exist;
  });


  it('#getXML', async function() {

    // given
    const { instance } = await renderEditor(diagramXML);

    // when
    const xml = await instance.getXML();

    // then
    expect(xml).to.exist;
    expect(xml).to.eql(diagramXML);
  });


  describe('#exportAs', function() {

    let instance;

    beforeEach(async function() {
      instance = (await renderEditor(diagramXML)).instance;
    });


    it('svg', async function() {
      const contents = await instance.exportAs('svg');

      expect(contents).to.exist;
      expect(contents).to.equal('<svg />');
    });


    it('png', async function() {
      const contents = await instance.exportAs('png');

      expect(contents).to.exist;
      expect(contents).to.contain('data:image/png');
    });


    it('jpeg', async function() {
      const contents = await instance.exportAs('jpeg');

      expect(contents).to.exist;
      expect(contents).to.contain('data:image/jpeg');
    });

  });


  describe('#listen', function() {

    function expectHandleChanged(event) {
      return async function() {
        const modeler = new BpmnModeler();

        const cache = new Cache();

        cache.add('editor', {
          cached: {
            modeler
          },
          __destroy: () => {}
        });

        const changedSpy = spy();

        await renderEditor(diagramXML, {
          id: 'editor',
          cache,
          onChanged: changedSpy
        });

        // reset history to avoid counting initial changed event
        changedSpy.resetHistory();
        modeler._emit(event);

        expect(changedSpy).to.have.been.called;
      };
    }


    it('import.done', expectHandleChanged('import.done'));


    it('saveXML.done', expectHandleChanged('saveXML.done'));


    it('commandStack.changed', expectHandleChanged('commandStack.changed'));


    it('selection.changed', expectHandleChanged('selection.changed'));


    it('attach', expectHandleChanged('attach'));


    it('elements.copied', expectHandleChanged('elements.copied'));


    it('propertiesPanel.focusin', expectHandleChanged('propertiesPanel.focusin'));


    it('propertiesPanel.focusout', expectHandleChanged('propertiesPanel.focusout'));


    it('variablesPanel.focusin', expectHandleChanged('variablesPanel.focusin'));


    it('variablesPanel.focusout', expectHandleChanged('variablesPanel.focusout'));


  });


  describe('linting', function() {

    describe('behavior', function() {

      let cache,
          instance,
          modeler,
          onActionSpy,
          rerender,
          unmount;

      beforeEach(async function() {
        modeler = new BpmnModeler();

        onActionSpy = spy();

        cache = new Cache();

        cache.add('editor', {
          cached: {
            modeler
          },
          __destroy: () => {}
        });

        const render = await renderEditor(diagramXML, {
          id: 'editor',
          cache,
          onAction: onActionSpy
        });

        instance = render.instance;
        rerender = render.rerender;
        unmount = render.unmount;
      });


      it('should lint on import', async function() {

        // then
        await waitFor(() => {

          // flush the pending lint instead of waiting out the debounce
          instance.linting.flush();

          const matchingCalls = onActionSpy.getCalls().filter(call => call.calledWithMatch('lint-tab'));
          expect(matchingCalls).to.have.lengthOf(1);
        });
      });


      it('should lint on change', async function() {

        onActionSpy.resetHistory();

        // when
        modeler._emit('commandStack.changed');

        instance.linting.flush();

        // then
        expect(onActionSpy).to.have.been.calledOnce;
        expect(onActionSpy).to.have.been.calledWithMatch('lint-tab');
      });


      it('should subscribe on mount and unsubscribe on unmount',
        async function() {

          onActionSpy.resetHistory();

          // when
          rerender();

          modeler._emit('commandStack.changed');

          instance.linting.flush();

          // then
          expect(onActionSpy).to.have.been.calledOnce;
          expect(onActionSpy).to.have.been.calledWithMatch('lint-tab');
        }
      );


      it('should not lint after the FEEL popup commits during unmount', function() {

        // given
        instance.linting.flush();
        onActionSpy.resetHistory();

        sinon.stub(modeler.get('feelPopup'), 'close').callsFake(() => {
          modeler._emit('commandStack.changed');
        });

        // when
        unmount();
        instance.linting.flush();

        // then
        expect(onActionSpy).not.to.have.been.calledWith('lint-tab');
      });


      it('should resume pending lint on remount', async function() {

        // given
        instance.linting.flush();
        onActionSpy.resetHistory();

        modeler._emit('commandStack.changed');
        unmount();

        // when
        const { instance: remountedInstance } = await renderEditor(diagramXML, {
          id: 'editor',
          cache,
          onAction: onActionSpy,
          waitForImport: false
        });

        remountedInstance.linting.flush();

        // then
        const matchingCalls = onActionSpy.getCalls()
          .filter(call => call.calledWithMatch('lint-tab'));

        expect(matchingCalls).to.have.lengthOf(1);
      });

    });


    describe('canvas markers', function() {

      it('should show while problems panel is open', async function() {

        // when
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: true,
              tab: 'linting'
            }
          }
        });

        // then
        expect(instance.getModeler().get('diagnosticsCanvasMarkers').isVisible()).to.be.true;
      });


      it('should hide while panel is closed', async function() {

        // when
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: false
            }
          }
        });

        // then
        expect(instance.getModeler().get('diagnosticsCanvasMarkers').isVisible()).to.be.false;
      });


      it('should hide while other panel tab is open', async function() {

        // when
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: true,
              tab: 'foo'
            }
          }
        });

        // then
        expect(instance.getModeler().get('diagnosticsCanvasMarkers').isVisible()).to.be.false;
      });

    });


    describe('linting plugin', function() {

      it('should publish all authoritative diagnostics and stop publishing on unmount', async function() {

        // given
        const onAction = spy();
        const { instance, unmount } = await renderEditor(diagramXML, { onAction });
        const diagnostics = instance.getModeler().get('diagnostics');
        const lint = { id: 'Task_1', severity: 'error', message: 'Lint' };
        const other = { id: 'Task_1', severity: 'warning', message: 'Other' };
        diagnostics.set('lint', [ lint ]);
        onAction.resetHistory();

        // when
        diagnostics.set('other', [ other ]);

        // then
        expect(onAction).to.have.been.calledWith('diagnostics-changed', {
          reports: [ { ...lint, source: 'lint' }, { ...other, source: 'other' } ]
        });

        // when
        unmount();
        onAction.resetHistory();
        diagnostics.set('other', []);

        // then
        expect(onAction).not.to.have.been.called;
      });


      it('should publish diagnostics on cached remount', async function() {

        // given
        const cache = new Cache();

        const { instance, unmount } = await renderEditor(diagramXML, { cache });

        unmount();

        // diagnostics changed while hidden
        const report = { id: 'Task_1', severity: 'error', message: 'Lint' };

        instance.getModeler().get('diagnostics').set('lint', [ report ]);

        const onAction = spy();

        // when
        await renderEditor(diagramXML, { cache, onAction, waitForImport: false });

        // then
        expect(onAction).to.have.been.calledWith('diagnostics-changed', {
          reports: [ { ...report, source: 'lint' } ]
        });
      });


      it('should publish and clear both lint sources together', async function() {

        // given
        const report = { id: 'Task_1', severity: 'error', message: 'Lint' };
        const ruleError = { rule: 'broken-rule', severity: 'warning', message: 'Failed' };

        const onAction = sinon.stub();
        onAction.withArgs('lint-tab').resolves({ reports: [ report ], ruleErrors: [ ruleError ] });

        const { instance } = await renderEditor(diagramXML, { onAction });

        instance.linting.cancel();
        onAction.resetHistory();

        // when
        await instance.handleLinting(DEFAULT_ENGINE_PROFILE);

        // then
        expect(onAction.withArgs('diagnostics-changed')).to.have.been.calledOnceWith('diagnostics-changed', {
          reports: [ { ...report, source: 'lint' }, { ...ruleError, source: 'lint-rule-errors' } ]
        });

        // when
        onAction.withArgs('lint-tab').resolves({ reports: [], ruleErrors: [] });
        onAction.resetHistory();
        await instance.handleLinting(DEFAULT_ENGINE_PROFILE);

        // then
        expect(onAction.withArgs('diagnostics-changed')).to.have.been.calledOnceWith('diagnostics-changed', {
          reports: []
        });
      });


      it('should ignore superseded lint result', async function() {

        // given
        const onAction = sinon.stub().returns(null);

        const { instance } = await renderEditor(diagramXML, { onAction });

        const setSpy = spy(instance.getModeler().get('diagnostics'), 'set');

        // when
        await instance.handleLinting(DEFAULT_ENGINE_PROFILE);

        // then
        expect(setSpy).not.to.have.been.called;
      });


      it('should apply host diagnostics after import', async function() {

        // given
        const report = { name: 'Engine profile', severity: 'warning', message: 'Mismatch' };

        // when
        const { instance } = await renderEditor(diagramXML, {
          hostDiagnostics: { 'engine-version': [ report ] }
        });

        // then
        await waitFor(() => {
          expect(instance.getModeler().get('diagnostics').get()).to.eql([
            { ...report, source: 'engine-version' }
          ]);
        });
      });


      it('should apply changed host diagnostics', async function() {

        // given
        const report = { name: 'Engine profile', severity: 'warning', message: 'Mismatch' };

        const { instance } = await renderEditor(diagramXML, {
          hostDiagnostics: { 'engine-version': [ report ] }
        });

        const setSpy = spy(instance.getModeler().get('diagnostics'), 'set');

        // when
        instance.componentDidUpdate({ ...instance.props, hostDiagnostics: {} });

        // then
        expect(setSpy).to.have.been.calledOnceWith('engine-version', [ report ]);
      });


      it('should not re-apply unchanged host diagnostics', async function() {

        // given
        const hostDiagnostics = { 'engine-version': [] };

        const { instance } = await renderEditor(diagramXML, { hostDiagnostics });

        const setSpy = spy(instance.getModeler().get('diagnostics'), 'set');

        // when
        instance.componentDidUpdate({ ...instance.props, hostDiagnostics });

        // then
        expect(setSpy).not.to.have.been.called;
      });


      it('should not show markers while importing (#6049)', async function() {

        // given
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: true,
              tab: 'linting'
            }
          }
        });

        const toggleSpy = spy(instance.getModeler().get('diagnosticsCanvasMarkers'), 'toggle');

        // assume a (re-)import is in progress
        await new Promise(resolve => instance.setState({ importing: true }, resolve));

        // when
        instance.componentDidUpdate(instance.props);

        // then
        expect(toggleSpy).not.to.have.been.called;
      });


      it('should not hide markers while importing (#6049)', async function() {

        // given
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: false
            }
          }
        });

        const toggleSpy = spy(instance.getModeler().get('diagnosticsCanvasMarkers'), 'toggle');

        // assume a (re-)import is in progress
        await new Promise(resolve => instance.setState({ importing: true }, resolve));

        // when
        instance.componentDidUpdate(instance.props);

        // then
        expect(toggleSpy).not.to.have.been.called;
      });


      it('should not toggle markers while an import is pending (#6049)', async function() {

        // given
        const { instance } = await renderEditor(diagramXML, {
          layout: {
            panel: {
              open: true,
              tab: 'linting'
            }
          }
        });

        // props are out of sync with the imported diagram => import pending
        instance.setCached({ lastXML: '<foo />' });

        await waitFor(() => {
          expect(instance.getCached().lastXML).to.equal('<foo />');
        });

        const toggleSpy = spy(instance.getModeler().get('diagnosticsCanvasMarkers'), 'toggle');

        // when re-rendered before the pending import completes
        instance.componentDidUpdate({ ...instance.props, xml: 'previous' });

        // then
        expect(toggleSpy).not.to.have.been.called;
      });

    });

  });


  describe('#handleChanged', function() {

    it('should notify about changes', async function() {

      // given
      const onChangedSpy = spy((state) => {

        // then
        expect(state).to.include({
          align: false,
          canvasFocused: true,
          copy: false,
          duplicate: false,
          defaultCopyCutPaste: false,
          defaultUndoRedo: false,
          dirty: true,
          distribute: false,
          editLabel: false,
          find: true,
          globalConnectTool: true,
          handTool: true,
          inputActive: false,
          lassoTool: true,
          moveCanvas: true,
          moveToOrigin: true,
          paste: true,
          redo: true,
          removeSelected: false,
          setColor: false,
          spaceTool: true,
          undo: true
        });
      });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          engineProfile: DEFAULT_ENGINE_PROFILE,
          lastXML: diagramXML,
          modeler: new BpmnModeler({
            modules: {
              clipboard: {
                isEmpty: () => true
              },
              commandStack: {
                canRedo: () => true,
                canUndo: () => true,
                _stackIdx: 1
              },
              selection: {
                get: () => []
              }
            }
          }),
          stackIdx: 2
        },
        __destroy: () => {}
      });

      const { instance } = await renderEditor(diagramXML, {
        id: 'editor',
        cache,
        onChanged: onChangedSpy,
        waitForImport: false
      });

      // when
      instance.handleChanged();

      // then
      expect(onChangedSpy).to.have.been.calledOnce;
    });


    it('should disable copy/cut/duplicate when only connections selected', async function() {

      // given
      const onChangedSpy = spy((state) => {

        // then
        expect(state).to.include({
          copy: false,
          copyAsImage: false,
          cut: false,
          duplicate: false
        });
      });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          engineProfile: DEFAULT_ENGINE_PROFILE,
          lastXML: diagramXML,
          modeler: new BpmnModeler({
            modules: {
              clipboard: {
                isEmpty: () => true
              },
              commandStack: {
                canRedo: () => true,
                canUndo: () => true,
                _stackIdx: 1
              },
              selection: {
                get: () => [ { waypoints: [ {}, {} ] } ]
              }
            }
          }),
          stackIdx: 2
        },
        __destroy: () => {}
      });

      const { instance } = await renderEditor(diagramXML, {
        id: 'editor',
        cache,
        onChanged: onChangedSpy,
        waitForImport: false
      });

      // when
      instance.handleChanged();

      // then
      expect(onChangedSpy).to.have.been.calledOnce;
    });


    it('should enable copy/cut/duplicate when shapes are selected', async function() {

      // given
      const onChangedSpy = spy((state) => {

        // then
        expect(state).to.include({
          copy: true,
          copyAsImage: true,
          cut: true
        });
      });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          engineProfile: DEFAULT_ENGINE_PROFILE,
          lastXML: diagramXML,
          modeler: new BpmnModeler({
            modules: {
              clipboard: {
                isEmpty: () => true
              },
              commandStack: {
                canRedo: () => true,
                canUndo: () => true,
                _stackIdx: 1
              },
              selection: {
                get: () => [ { id: 'shape1' }, { waypoints: [ {}, {} ] } ]
              }
            }
          }),
          stackIdx: 2
        },
        __destroy: () => {}
      });

      const { instance } = await renderEditor(diagramXML, {
        id: 'editor',
        cache,
        onChanged: onChangedSpy,
        waitForImport: false
      });

      // when
      instance.handleChanged();

      // then
      expect(onChangedSpy).to.have.been.calledOnce;
    });


    it('should notify about plugin related changes', async function() {

      // given
      const changedSpy = sinon.spy();

      const { instance } = await renderEditor(diagramXML, {
        id: 'editor',
        onChanged: changedSpy
      });

      changedSpy.resetHistory();

      // when
      instance.handleChanged();

      // then
      expect(changedSpy).to.be.calledOnce;

      const state = changedSpy.firstCall.args[0];

      expect(state).to.have.property('bpmn');
      expect(state).to.have.property('editable');
      expect(state).to.have.property('elementsSelected');
      expect(state).to.have.property('inactiveInput');
    });


    describe('edit menu', function() {

      const includesEntryDeeply = (editMenu, label) => {
        return editMenu.filter(entries => {
          return entries.some(e => e.label === label);
        }).length > 0;
      };

      it('should provide undo/redo entries', async function() {

        // given
        const changedSpy = (state) => {

          const editMenuEntries = getUndoRedoEntries(state);

          // then
          expect(state.editMenu).to.deep.include(editMenuEntries);

        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });


      it('should provide copy/paste entries', async function() {

        // given
        const changedSpy = (state) => {

          const editMenuEntries = getCopyCutPasteEntries(state);

          // then
          expect(state.editMenu).to.deep.include(editMenuEntries);

        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });


      it('should provide tool entries', async function() {

        // given
        const changedSpy = (state) => {

          const editMenuEntries = getToolEntries(state);

          // then
          expect(state.editMenu).to.deep.include(editMenuEntries);

        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });


      it('should provide find entries', async function() {

        // given
        const changedSpy = (state) => {

          const editMenuEntries = getDiagramFindEntries(state);

          // then
          expect(state.editMenu).to.deep.include(editMenuEntries);

        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });


      it('should provide selection + canvas entries', async function() {

        // given
        const changedSpy = (state) => {

          const editMenuEntries = [
            ...getCanvasEntries(state),
            ...getSelectionEntries(state)
          ];

          // then
          expect(state.editMenu).to.deep.include(editMenuEntries);

        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });


      it('should provide align/distribute entries', async function() {

        // given
        const changedSpy = (state) => {

          // then
          expect(includesEntryDeeply(state.editMenu, 'Align Elements')).to.be.true;
          expect(includesEntryDeeply(state.editMenu, 'Distribute Elements')).to.be.true;
        };

        const { instance } = await renderEditor(diagramXML, {
          onChanged: changedSpy
        });

        // when
        instance.handleChanged();
      });

    });

  });


  describe('#handleContextMenu', function() {

    it('should call onContextMenu for non-input elements', async function() {

      // given
      const onContextMenuSpy = spy();

      const { instance } = await renderEditor(diagramXML, {
        onContextMenu: onContextMenuSpy
      });

      const div = document.createElement('div');
      const event = { target: div };

      // when
      instance.handleContextMenu(event);

      // then
      expect(onContextMenuSpy).to.have.been.calledOnceWith(event);
    });


    it('should NOT call onContextMenu for text inputs', async function() {

      // given
      const onContextMenuSpy = spy();

      const { instance } = await renderEditor(diagramXML, {
        onContextMenu: onContextMenuSpy
      });

      const textarea = document.createElement('textarea');
      const event = { target: textarea };

      // when
      instance.handleContextMenu(event);

      // then
      expect(onContextMenuSpy).to.not.have.been.called;
    });


    it('should NOT call onContextMenu for contentEditable elements', async function() {

      // given
      const onContextMenuSpy = spy();

      const { instance } = await renderEditor(diagramXML, {
        onContextMenu: onContextMenuSpy
      });

      const div = document.createElement('div');
      div.setAttribute('contenteditable', 'true');
      const event = { target: div };

      // when
      instance.handleContextMenu(event);

      // then
      expect(onContextMenuSpy).to.not.have.been.called;
    });

  });


  describe('#triggerAction', function() {

    [ false, true ].forEach(dirty => {

      it(`should save pending popup edits without closing the popup (${dirty ? 'dirty' : 'clean'} diagram)`, async function() {

        // given
        const editorActions = { trigger: sinon.spy() };
        const modeler = new BpmnModeler({ modules: { editorActions } });
        const cache = new Cache();

        cache.add('editor', { cached: { modeler } });

        const { instance } = await renderEditor(diagramXML, { cache });
        const popup = modeler.get('feelPopup');
        const updatedXML = diagramXML.replace('name="Task"', 'name="=1 + 1"');
        const closeSpy = sinon.spy(popup, 'close');
        const commitStub = sinon.stub(popup, 'commit').callsFake(() => {
          modeler.xml = updatedXML;
          modeler.get('commandStack').execute(1);
        });

        if (dirty) {
          modeler.get('commandStack').execute(1);
        }

        // when
        instance.triggerAction('saveTab.start');
        const xml = await instance.getXML();

        // then
        expect(xml).to.equal(updatedXML);
        expect(commitStub).to.have.been.calledOnce;
        expect(closeSpy).not.to.have.been.called;
        expect(editorActions.trigger).to.have.been.calledWithExactly('saveTab.start', {});
      });

    });


    it('should return value of editor action', async function() {

      // given
      const editorActions = {
        trigger(action, context) {
          if (action === 'foo') {
            return 'bar';
          }
        }
      };

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              editorActions
            }
          })
        }
      });

      // when
      const { instance } = await renderEditor(diagramXML, { cache });

      // when
      const returnValue = instance.triggerAction('foo');

      // then
      expect(returnValue).to.equal('bar');
    });


    it('should trigger showLintError', async function() {

      // given
      const lintError = {
        id: 'foo',
        message: 'Foo'
      };

      const { instance } = await renderEditor(diagramXML);

      const showSpy = spy(instance.getModeler().get('diagnostics'), 'show');

      // when
      instance.triggerAction('showLintError', lintError);

      // then
      expect(showSpy).to.have.been.calledOnceWith(lintError);
    });

  });


  describe('layout', function() {

    describe('side panel', function() {

      describe('properties panel', function() {

        it('should persist popup layout before detaching the editor', async function() {

          // given
          const onLayoutChanged = sinon.spy();
          const { instance, unmount } = await renderEditor(diagramXML, { onLayoutChanged });
          const modeler = instance.getModeler();
          const popups = {
            feel: {
              size: { width: 450, height: 300 },
              position: { top: 25, left: 35 }
            }
          };
          sinon.stub(modeler.get('feelPopup'), 'close').callsFake(() => {
            modeler._emit('propertiesPanel.layoutChanged', { layout: { popups } });
          });
          onLayoutChanged.resetHistory();

          // when
          unmount();

          // then
          expect(onLayoutChanged).to.have.been.calledWithExactly({
            propertiesPanel: { popups }
          });
        });


        it('should react to new layout', async function() {

          // given
          const { instance, rerender } = await renderEditor(diagramXML);

          const setLayoutSpy = spy(instance.getModeler().get('propertiesPanel'), 'setLayout');

          // when
          rerender(diagramXML, {
            layout: {
              propertiesPanel: {
                groups: {
                  foo: {
                    open: true
                  }
                }
              }
            }
          });

          // then
          expect(setLayoutSpy).to.have.been.calledOnce;
          expect(setLayoutSpy).to.have.been.calledWith({
            groups: {
              foo: {
                open: true
              }
            }
          });

        });


        it('should not react to new layout if no changes', async function() {

          // given
          const { instance, rerender } = await renderEditor(diagramXML);

          const setLayoutSpy = spy(instance.getModeler().get('propertiesPanel'), 'setLayout');

          // when
          rerender(diagramXML, {
            layout: {
              propertiesPanel: {}
            }
          });

          // then
          expect(setLayoutSpy).to.have.not.been.called;
        });


        it('should supply layout to properties panel', async function() {

          // given
          const propertiesPanelLayout = {
            groups: {
              customGroup: {
                open: true
              }
            }
          };

          const layout = {
            propertiesPanel: propertiesPanelLayout
          };

          // when
          const { instance } = await renderEditor(diagramXML, {
            layout
          });


          // then
          const modeler = instance.getModeler();

          expect(modeler.options.propertiesPanel.layout).to.exist;
          expect(modeler.options.propertiesPanel.layout).to.eql(propertiesPanelLayout);
        });


        it('should update cached layout', async function() {

          // given
          const cache = new Cache();

          const modeler = new BpmnModeler({
            propertiesPanel: {
              layout: { }
            }
          });

          cache.add('editor', {
            cached: {
              modeler: modeler
            },
            __destroy: () => {}
          });

          const propertiesPanel = modeler.get('propertiesPanel');

          const layoutSpy = spy(propertiesPanel, 'setLayout');

          // when
          await renderEditor(diagramXML, {
            id: 'editor',
            cache,
            layout: {
              propertiesPanel: {
                groups: {
                  general: {
                    open: true
                  }
                }
              }
            }
          });

          // then
          expect(layoutSpy).to.have.been.called;
        });

      });


      it('should close (default is open, no layout)', async function() {

        // given
        const layout = {};

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledOnce;
        });

        // then
        expect(onLayoutChanged).to.have.been.calledOnce;

        const callArg = onLayoutChanged.getCall(0).args[0];

        expect(callArg).to.deep.include({
          sidePanel: {
            open: false,
            tab: 'properties',
            width: 280
          }
        });
      });


      it('should open', async function() {

        // given
        let layout = {
          sidePanel: {
            open: false
          }
        };

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledOnce;
        });

        // then
        expect(onLayoutChanged).to.have.been.calledOnce;

        const callArg = onLayoutChanged.getCall(0).args[0];
        expect(callArg).to.deep.include({
          sidePanel: {
            open: true,
            tab: 'properties',
            width: 280
          }
        });
      });


      it('should close', async function() {

        // given
        let layout = {
          sidePanel: {
            open: true
          }
        };

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        // then
        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledWithMatch({
            sidePanel: {
              open: false
            }
          });
        });
      });


      it('should close via title bar close button', async function() {

        // given
        const layout = {
          sidePanel: {
            open: true
          }
        };

        const onLayoutChanged = sinon.spy();

        const { getByText } = await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const detailsTitle = getByText('Details');
        const detailsSidePanel = detailsTitle.closest('.side-panel');
        const closeButton = getByRole(detailsSidePanel, 'button', { name: 'Close panel' });

        fireEvent.click(closeButton);

        // then
        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledOnce;
        });

        const callArg = onLayoutChanged.getCall(0).args[0];

        expect(callArg.sidePanel.open).to.be.false;
      });

    });

    describe('variables panel', function() {

      it('should close (default is open, no layout)', async function() {

        // given
        const layout = {};

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.variables-side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledOnce;
        });

        // then
        expect(onLayoutChanged).to.have.been.calledOnce;

        const callArg = onLayoutChanged.getCall(0).args[0];

        expect(callArg).to.deep.include({
          variablesSidePanel: {
            open: false,
            width: 280
          }
        });
      });


      it('should open', async function() {

        // given
        let layout = {
          variablesSidePanel: {
            open: false
          }
        };

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.variables-side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledOnce;
        });

        // then
        expect(onLayoutChanged).to.have.been.calledOnce;

        const callArg = onLayoutChanged.getCall(0).args[0];
        expect(callArg).to.deep.include({
          variablesSidePanel: {
            open: true,
            width: 280
          }
        });
      });


      it('should close', async function() {

        // given
        let layout = {
          variablesSidePanel: {
            open: true
          }
        };

        const onLayoutChanged = sinon.spy();

        await renderEditor(diagramXML, {
          layout,
          onLayoutChanged
        });

        // when
        const toggle = document.querySelector('.variables-side-panel .resizer');

        fireEvent.mouseDown(toggle);
        fireEvent.mouseUp(toggle);

        // then
        await waitFor(() => {
          expect(onLayoutChanged).to.have.been.calledWithMatch({
            variablesSidePanel: { open: false }
          });
        });
      });

    });


    describe('grid', function() {

      it('should react to new layout', async function() {

        // given
        const { instance, rerender } = await renderEditor(diagramXML);

        const toggleGridSpy = spy(instance.getModeler().get('grid'), 'toggle');

        // when
        rerender(diagramXML, {
          layout: {
            grid: {
              visible: false
            }
          }
        });

        // then
        expect(toggleGridSpy).to.have.been.calledOnceWith(false);

      });


      it('should not react to new layout if no changes', async function() {

        // given
        const { instance, rerender } = await renderEditor(diagramXML);

        const toggleGridSpy = spy(instance.getModeler().get('grid'), 'toggle');

        // when
        rerender(diagramXML, {
          layout: { }
        });

        // then
        expect(toggleGridSpy).to.have.not.been.called;

      });


      it('should update cached layout', async function() {

        // given
        const cache = new Cache();

        const modeler = new BpmnModeler({});

        cache.add('editor', {
          cached: {
            modeler: modeler
          },
          __destroy: () => {}
        });

        const grid = modeler.get('grid');

        const toggleSpy = spy(grid, 'toggle');

        // when
        await renderEditor(diagramXML, {
          id: 'editor',
          cache,
          layout: {
            grid: {
              visible: false
            }
          }
        });

        // then
        expect(toggleSpy).to.have.been.called;
      });

    });


    it('should handle missing layout', async function() {

      // given
      const layout = { };

      // then
      await renderEditor(diagramXML, {
        layout
      });

    });

  });


  describe('errors', function() {

    // TODO
    it('should handle template error');


    it('should handle XML export error', async function() {

      // given
      const errorSpy = spy();

      const { instance } = await renderEditor('export-error', {
        onError: errorSpy
      });

      // make sure editor is dirty
      const commandStack = instance.getModeler().get('commandStack');

      commandStack.execute(1);

      // when
      let err;

      try {
        await instance.getXML();
      } catch (e) {
        err = e;
      }

      // then
      expect(err).to.exist;
      expect(errorSpy).to.have.been.calledOnce;
    });


    it('should handle image export error', async function() {

      // given
      const errorSpy = spy();

      const { instance } = await renderEditor('export-as-error', {
        onError: errorSpy
      });

      // when
      let err;

      try {
        await instance.exportAs('svg');
      } catch (e) {
        err = e;
      }

      // then
      expect(err).to.exist;
      expect(err.message).to.equal('failed to save svg');
      expect(errorSpy).to.have.been.calledOnce;
    });

  });


  describe('import', function() {

    afterEach(sinon.restore);


    it('should import without errors and warnings', async function() {

      // given
      const onImportSpy = spy((error, warnings) => {

        // then
        expect(error).to.not.exist;
        expect(warnings).to.be.empty;
      });

      // when
      await renderEditor(diagramXML, {
        onImport: onImportSpy
      });

      // then
      expect(onImportSpy).to.have.been.calledOnce;
    });


    it('should import with warnings', async function() {

      // given
      const onImportSpy = spy((error, warnings) => {

        // then
        expect(error).to.not.exist;
        expect(warnings).to.have.length(1);
      });

      // when
      await renderEditor('import-warnings', {
        onImport: onImportSpy
      });

      // then
      expect(onImportSpy).to.have.been.calledOnce;
    });


    it('should import with error', async function() {

      // given
      const onImportSpy = spy((error, warnings) => {

        // then
        expect(error).to.exist;
        expect(warnings).to.have.length(0);
      });

      // when
      await renderEditor('import-error', {
        onImport: onImportSpy
      });

      // then
      expect(onImportSpy).to.have.been.calledOnce;
    });


    it('should not import when provided xml is the same as the cached one', async function() {

      // given
      const onImportSpy = sinon.spy();

      // use on import spy
      const cache = new Cache();

      cache.add('editor', {
        cached: {
          lastXML: diagramXML,
          modeler: new BpmnModeler()
        }
      });

      await renderEditor(diagramXML, {
        cache,
        waitForImport: false,
        onImport: onImportSpy
      });

      // then
      waitFor(() => {
        expect(onImportSpy).to.have.not.been.called;
      });
    });


    it('should not import when props did not change', async function() {

      // given
      const { instance } = await renderEditor(diagramXML);

      const isImportNeededSpy = sinon.spy(instance, 'isImportNeeded');

      // when
      await instance.componentDidUpdate({
        xml: diagramXML
      });

      // then
      expect(isImportNeededSpy).to.be.called;
      expect(isImportNeededSpy).to.have.always.returned(false);

    });


    it('should unset lastXML on import error', async function() {

      // given
      const { instance } = await renderEditor(diagramXML);

      // assume
      expect(instance.getCached().lastXML).to.equal(diagramXML);

      // when
      await instance.importXML('import-error');

      // then
      await waitFor(() => {
        expect(instance.getCached().lastXML).to.be.null;
      });
    });

  });


  describe('element templates', function() {

    it('should load templates when mounted', async function() {

      // given
      const getConfigSpy = sinon.spy(),
            elementTemplatesLoaderMock = { setTemplates() {} };

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderMock
            }
          })
        }
      });

      // when
      await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigSpy
      });

      // expect
      expect(getConfigSpy).to.be.called;
      expect(getConfigSpy).to.be.calledWith('bpmn.elementTemplates');
    });


    it('should reload templates on action triggered', async function() {

      // given
      // each fetch returns different templates so the reload is applied
      let call = 0;

      const getConfigStub = sinon.stub().callsFake(() => Promise.resolve([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': `template-${ call++ }`
        }
      ]));

      const elementTemplatesLoaderStub = sinon.stub({ setTemplates() {} });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderStub
            }
          })
        }
      });

      // when
      const { instance } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub
      });

      await instance.triggerAction('elementTemplates.reload');

      // expect
      expect(getConfigStub).to.be.calledTwice;
      expect(getConfigStub).to.be.always.calledWith('bpmn.elementTemplates');
      expect(elementTemplatesLoaderStub.setTemplates).to.be.calledTwice;
    });


    it('should not re-set unchanged templates on reload', async function() {

      // given
      const getConfigStub = sinon.stub().resolves([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': 'template-1'
        }
      ]);

      const setTemplatesSpy = sinon.spy();

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: { setTemplates: setTemplatesSpy }
            }
          })
        }
      });

      const { instance } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub
      });

      // templates were set once on mount
      expect(setTemplatesSpy).to.be.calledOnce;

      // when
      // reload fetches the same templates
      await instance.triggerAction('elementTemplates.reload');

      // then
      // identical templates are not re-applied (no re-validation, linter kept)
      expect(setTemplatesSpy).to.be.calledOnce;
    });


    it('should not reload templates on save (unchanged path)', async function() {

      // given
      const getConfigSpy = sinon.spy(),
            setTemplatesSpy = sinon.spy(),
            elementTemplatesLoaderMock = { setTemplates: setTemplatesSpy };

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderMock
            }
          })
        }
      });

      const { rerender } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigSpy,
        file: { path: '/bar' }
      });

      getConfigSpy.resetHistory();
      setTemplatesSpy.resetHistory();

      // when
      // save replaces the file object, but the path is unchanged
      rerender(diagramXML, {
        file: { path: '/bar' }
      });

      // expect
      // templates are NOT re-fetched / re-validated on save
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(getConfigSpy).not.to.have.been.called;
      expect(setTemplatesSpy).not.to.have.been.called;
    });


    it('should reload templates when file path changes', async function() {

      // given
      let call = 0;

      const getConfigStub = sinon.stub().callsFake(() => Promise.resolve([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': `template-${ call++ }`
        }
      ]));

      const setTemplatesSpy = sinon.spy(),
            elementTemplatesLoaderMock = { setTemplates: setTemplatesSpy };

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          feelPlayground: new FeelPlayground(),
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderMock
            }
          })
        }
      });

      const { rerender } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub,
        file: { path: '/bar' }
      });

      getConfigStub.resetHistory();
      setTemplatesSpy.resetHistory();

      // when
      // e.g. save-as to a new path, exposing different local templates
      rerender(diagramXML, {
        file: { path: '/baz' }
      });

      // expect
      await waitFor(() => {
        expect(getConfigStub).to.be.calledOnce;
      });
      expect(getConfigStub).to.be.calledWith('bpmn.elementTemplates');
      expect(setTemplatesSpy).to.be.calledOnce;
    });


    it('should re-lint when saved to a path with other templates', async function() {

      // given
      let call = 0;

      const getConfigStub = sinon.stub().callsFake(() => Promise.resolve([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': `template-${ call++ }`
        }
      ]));

      const onActionSpy = sinon.spy();

      const modeler = new BpmnModeler({
        modules: {
          elementTemplatesLoader: {
            setTemplates() {
              modeler._emit('elementTemplates.changed');
            }
          }
        }
      });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          feelPlayground: new FeelPlayground(),
          modeler
        }
      });

      const { instance, rerender } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub,
        file: { path: '/bar' },
        onAction: onActionSpy
      });

      await waitFor(() => expect(getConfigStub).to.have.been.calledOnce);

      onActionSpy.resetHistory();

      // when
      // the app does not re-lint on save; save-as changes the path, which may
      // expose other templates, the only lint input that depends on the path
      rerender(diagramXML, {
        file: { path: '/baz' },
        onAction: onActionSpy
      });

      // then
      await waitFor(() => {
        expect(onActionSpy).to.have.been.calledWith('element-templates-changed');
      });

      instance.linting.flush();

      expect(onActionSpy).to.have.been.calledWithMatch('lint-tab');
    });


    it('should reload templates when the app regains focus', async function() {

      // given
      // each fetch returns different templates so the reload is applied
      let call = 0;

      const getConfigStub = sinon.stub().callsFake(() => Promise.resolve([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': `template-${ call++ }`
        }
      ]));

      const setTemplatesSpy = sinon.spy(),
            elementTemplatesLoaderMock = { setTemplates: setTemplatesSpy };

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderMock
            }
          })
        }
      });

      const { emit } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub
      });

      getConfigStub.resetHistory();
      setTemplatesSpy.resetHistory();

      // when
      // an external process may have edited local templates while away
      emit('app.focused');

      // then
      await waitFor(() => {
        expect(getConfigStub).to.be.calledOnce;
      });
      expect(getConfigStub).to.be.calledWith('bpmn.elementTemplates');
      expect(setTemplatesSpy).to.be.calledOnce;
    });


    it('should not re-set unchanged templates when the app regains focus', async function() {

      // given
      const getConfigStub = sinon.stub().resolves([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': 'template-1'
        }
      ]);

      const setTemplatesSpy = sinon.spy();

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: { setTemplates: setTemplatesSpy }
            }
          })
        }
      });

      const { emit } = await renderEditor(diagramXML, {
        cache,
        getConfig: getConfigStub
      });

      // templates were set once on mount
      expect(setTemplatesSpy).to.be.calledOnce;

      // when
      // focus fetches the same templates
      emit('app.focused');

      // then
      // identical templates are not re-applied (no re-validation, linter kept)
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(setTemplatesSpy).to.be.calledOnce;
    });


    it('should not reload templates on focus after unmount', async function() {

      // given
      let call = 0;

      const getConfigStub = sinon.stub().callsFake(() => Promise.resolve([
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': `template-${ call++ }`
        }
      ]));

      const { emit, unmount } = await renderEditor(diagramXML, {
        getConfig: getConfigStub
      });

      getConfigStub.resetHistory();

      // when
      // the subscription is cancelled on unmount
      unmount();

      emit('app.focused');

      // then
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(getConfigStub).not.to.have.been.called;
    });


    it('should invalidate linter and re-lint when element templates change', async function() {

      // given
      const onActionSpy = sinon.spy();

      const { instance } = await renderEditor(diagramXML, {
        onAction: onActionSpy
      });

      onActionSpy.resetHistory();

      // when
      instance.getModeler()._emit('elementTemplates.changed');

      instance.linting.flush();

      // then
      // the app is asked to invalidate the cached linter for this tab ...
      expect(onActionSpy).to.have.been.calledWith('element-templates-changed');

      // ... and the editor re-lints through its own (debounced) path
      expect(onActionSpy).to.have.been.calledWithMatch('lint-tab');
    });


    it('should ONLY load cloud templates', async function() {

      // given
      const cloudTemplates = [
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': 'one'
        },
        {
          '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema0.1.0/resources/schema.json',
          'id': 'two'
        },
        {
          '$schema': 'https://cdn.jsdelivr.net/npm/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
          'id': 'three'
        }
      ];

      const otherTemplates = [
        {
          '$schema': 'https://unpkg.com/@camunda/element-templates-json-schema/resources/schema.json',
          'id': 'four'
        },
        {
          'id': 'five'
        }
      ];

      const allTemplates = [
        ...cloudTemplates, ...otherTemplates
      ];

      const getConfig = () => allTemplates;

      const elementTemplatesLoaderStub = sinon.stub({ setTemplates() {} });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: elementTemplatesLoaderStub
            }
          })
        }
      });

      // when
      await renderEditor(diagramXML, {
        cache,
        getConfig
      });

      // expect
      expect(elementTemplatesLoaderStub.setTemplates).not.to.be.calledWith(allTemplates);
      expect(elementTemplatesLoaderStub.setTemplates).to.be.calledWith(cloudTemplates);
    });


    it('should provide modeler version for element templates', async function() {

      // given
      const modelerVersion = '5.30.0';

      Metadata.init({ version: modelerVersion });

      // when
      const { instance } = await renderEditor(engineProfileXML);
      const { modeler } = instance.getCached();

      // then
      expect(modeler.options.elementTemplates.engines).to.eql({ camundaDesktopModeler: modelerVersion });
    });


    it('should set FEEL engines from imported runtime version', async function() {

      // given
      const modeler = new BpmnModeler();
      const propertiesPanel = modeler.get('propertiesPanel');

      sinon.spy(propertiesPanel, 'setFeelLanguageContext');

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler
        }
      });

      // when
      await renderEditor(engineProfileXML, { cache });

      // then
      expect(propertiesPanel.setFeelLanguageContext).to.be.calledWith({
        engines: {
          camunda: '1.1.0'
        }
      });
    });


    it('should set engines when runtime version changes', async function() {

      // given
      const appVersion = '5.30.0';

      Metadata.init({ version: appVersion });

      const elementTemplatesMock = {
        setEngines: sinon.spy(),
        getEngines: () => ({ camundaDesktopModeler: appVersion })
      };

      const modeler = new BpmnModeler({
        modules: {
          elementTemplates: elementTemplatesMock
        }
      });

      const propertiesPanel = modeler.get('propertiesPanel');

      sinon.spy(propertiesPanel, 'setFeelLanguageContext');

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler
        }
      });

      // when
      const { instance } = await renderEditor(engineProfileXML, { cache });

      instance.engineProfile.set({
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '8.5'
      });

      // then
      const expectedEngines = {
        camundaDesktopModeler: appVersion,
        camunda: '8.5'
      };

      expect(elementTemplatesMock.setEngines).to.be.calledWith(expectedEngines);
      expect(propertiesPanel.setFeelLanguageContext).to.be.calledWith({
        engines: {
          camunda: '8.5'
        }
      });
    });


    it('should load element templates for existing diagram', async function() {

      // given
      const setTemplatesSpy = sinon.spy();

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              elementTemplatesLoader: { setTemplates: setTemplatesSpy }
            }
          })
        }
      });

      // when
      await renderEditor(engineProfileXML, {
        cache,
        isNew: false,
        getConfig: () => Promise.resolve([
          {
            '$schema': 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
            'id': 'template-1'
          }
        ])
      });

      // then
      // templates are loaded once, on import
      expect(setTemplatesSpy).to.be.calledOnce;
    });


    it('should apply default templates to unsaved diagram', async function() {

      // given
      const modeler = new BpmnModeler();

      const invokeSpy = sinon.spy(modeler, 'invoke');

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler
        }
      });

      // when
      await renderEditor(diagramXML, {
        cache,
        isNew: true
      });

      // then
      expect(invokeSpy).to.have.been.calledWith(applyDefaultTemplates);
    });


    it('should NOT apply default templates to unsaved diagram twice', async function() {

      // given
      const modeler = new BpmnModeler();

      const invokeSpy = sinon.spy(modeler, 'invoke');

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler,
          defaultTemplatesApplied: true
        }
      });

      // when
      await renderEditor(diagramXML, {
        cache,
        isNew: true
      });

      // then
      expect(invokeSpy).not.to.have.been.called;
    });


    it('should NOT apply default templates to saved diagram', async function() {

      // given
      const modeler = new BpmnModeler();

      const invokeSpy = sinon.spy(modeler, 'invoke');

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler
        }
      });

      // when
      renderEditor(diagramXML, {
        cache,
        isNew: false
      });

      // then
      expect(invokeSpy).not.to.have.been.called;
    });


    it('should handle template errors as warning', async function() {

      // given
      const warningSpy = spy();

      const error1 = new Error('template error 1');
      const error2 = new Error('template error 2');
      const error3 = new Error('template error 3');

      const { instance } = await renderEditor(diagramXML, {
        onWarning: warningSpy
      });

      // when
      await instance.handleElementTemplateErrors({ errors: [ error1, error2, error3 ] });

      // then
      expect(warningSpy).to.have.been.calledThrice;
      expect(warningSpy).to.have.been.calledWith({ message: error1.message });
      expect(warningSpy).to.have.been.calledWith({ message: error2.message });
      expect(warningSpy).to.have.been.calledWith({ message: error3.message });
    });


    it('should NOT warn when there are no template errors', async function() {

      // given
      const warningSpy = spy();

      const { instance } = await renderEditor(diagramXML, {
        onWarning: warningSpy
      });

      // when
      await instance.handleElementTemplateErrors({ errors: [] });

      // then
      expect(warningSpy).not.to.have.been.called;
    });

  });


  describe('resources', function() {

    it('should reload resources on action triggered', async function() {

      // given
      const resourceLoaderStub = sinon.stub({ reload() {} });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              'resources.resourceLoader': resourceLoaderStub
            }
          })
        }
      });

      // when
      const { instance } = await renderEditor(diagramXML, {
        cache
      });

      await instance.triggerAction('resources.reload');

      // expect
      expect(resourceLoaderStub.reload).to.be.calledOnce;
    });
  });


  describe('dirty state', function() {

    let instance;

    beforeEach(async function() {
      instance = (await renderEditor(diagramXML)).instance;
    });


    it('should NOT be dirty initially', function() {

      // then
      const dirty = instance.isDirty();

      expect(dirty).to.be.false;
    });


    it('should be dirty after modeling', function() {

      // given
      const { modeler } = instance.getCached();

      // when
      // execute 1 command
      modeler.get('commandStack').execute(1);

      // then
      const dirty = instance.isDirty();

      expect(dirty).to.be.true;
    });


    it('should NOT be dirty after modeling -> undo', function() {

      // given
      const { modeler } = instance.getCached();

      modeler.get('commandStack').execute(1);

      // when
      modeler.get('commandStack').undo();

      // then
      const dirty = instance.isDirty();

      expect(dirty).to.be.false;
    });


    it('should NOT be dirty after save', async function() {

      // given
      const { modeler } = instance.getCached();

      // execute 1 command
      modeler.get('commandStack').execute(1);

      // when
      await instance.getXML();

      // then
      await waitFor(() => {
        const dirty = instance.isDirty();
        expect(dirty).to.be.false;
      });
    });


    it('should be dirty after export error', async function() {

      // given
      const { instance } = await renderEditor('export-error');

      const { modeler } = instance.getCached();

      // execute 1 command
      modeler.get('commandStack').execute(1);

      let err;

      // when
      try {
        await instance.getXML();
      } catch (e) {
        err = e;
      }

      // then
      const dirty = instance.isDirty();

      expect(err).to.exist;
      expect(dirty).to.be.true;
    });

  });


  describe('properties panel actions', function() {

    it('should switch to properties tab on propertiesPanel.showEntry', async function() {

      // given
      const onLayoutChangedSpy = sinon.spy();
      const { instance } = await renderEditor(diagramXML, {
        layout: {
          sidePanel: {
            open: true,
            tab: 'test',
            width: 280
          }
        },
        onLayoutChanged: onLayoutChangedSpy
      });

      const modeler = instance.getModeler();

      onLayoutChangedSpy.resetHistory();

      // when
      modeler._emit('propertiesPanel.showEntry', { id: 'foo' });

      // then
      expect(onLayoutChangedSpy).to.have.been.calledWith({
        sidePanel: {
          open: true,
          tab: 'properties',
          width: 280
        }
      });
    });

    it('should not update layout if properties tab is already active and open', async function() {

      // given
      const onLayoutChangedSpy = sinon.spy();
      const { instance } = await renderEditor(diagramXML, {
        layout: {
          sidePanel: {
            open: true,
            tab: 'properties',
            width: 280
          }
        },
        onLayoutChanged: onLayoutChangedSpy
      });

      const modeler = instance.getModeler();

      onLayoutChangedSpy.resetHistory();

      // when
      modeler._emit('propertiesPanel.showEntry', { id: 'foo' });

      // then
      expect(onLayoutChangedSpy).not.to.have.been.called;
    });


    it('should toggle properties panel', async function() {

      // given
      const onLayoutChangedSpy = sinon.spy();
      const { instance } = await renderEditor(diagramXML, {
        layout: {
          sidePanel: {
            open: false,
          }
        },
        onLayoutChanged: onLayoutChangedSpy
      });

      // when
      instance.triggerAction('toggleProperties');

      // then
      expect(onLayoutChangedSpy).to.be.calledOnceWith({
        sidePanel: {
          open: true,
          tab: 'properties',
          width: 280
        }
      });
    });

  });


  describe('grid actions', function() {

    it('should toggle grid', async function() {

      // given
      const onLayoutChangedSpy = sinon.spy();
      const {
        instance
      } = await renderEditor(diagramXML, {
        layout: {
          grid: {
            visible: false
          }
        },
        onLayoutChanged: onLayoutChangedSpy
      });

      // when
      instance.triggerAction('toggleGrid');

      // then
      expect(onLayoutChangedSpy).to.be.calledOnceWith({
        grid: {
          visible: true
        }
      });
    });

  });


  describe('zoom actions', function() {

    let editorActionsStub,
        instance;

    beforeEach(async function() {

      // given
      editorActionsStub = sinon.stub({ trigger() {} });

      const cache = new Cache();

      cache.add('editor', {
        cached: {
          modeler: new BpmnModeler({
            modules: {
              editorActions: editorActionsStub
            }
          })
        }
      });

      instance = (await renderEditor(diagramXML, { cache })).instance;
    });


    afterEach(sinon.restore);


    it('should zoom in', function() {

      // when
      instance.triggerAction('zoomIn');

      // then
      expect(editorActionsStub.trigger).to.be.calledOnceWith('stepZoom', {
        value: 1
      });
    });


    it('should zoom out', function() {

      // when
      instance.triggerAction('zoomOut');

      // then
      expect(editorActionsStub.trigger).to.be.calledOnceWith('stepZoom', {
        value: -1
      });
    });


    it('should zoom to fit diagram', function() {

      // when
      instance.triggerAction('zoomFit');

      // then
      expect(editorActionsStub.trigger).to.be.calledOnceWith('zoom', {
        value: 'fit-viewport'
      });
    });


    it('should reset zoom', async function() {

      // when
      instance.triggerAction('resetZoom');

      // then
      expect(editorActionsStub.trigger).to.be.calledOnceWith('zoom', {
        value: 1
      });
    });

  });


  describe('extensions event emitting', function() {

    let recordActions, emittedEvents;

    beforeEach(function() {
      emittedEvents = [];

      recordActions = (type, payload) => {
        emittedEvents.push({ type, payload });
      };
    });

    it('should notify when modeler configures', async function() {

      // when
      await renderEditor(diagramXML, {
        emit: recordActions
      });

      // then
      const modelerConfigureEvent = getEvent(emittedEvents, 'bpmn.modeler.configure');

      const {
        payload
      } = modelerConfigureEvent;

      expect(modelerConfigureEvent).to.exist;
      expect(payload.middlewares).to.exist;
    });


    it('should notify when modeler was created', async function() {

      // when
      const { instance } = await renderEditor(diagramXML, {
        emit: recordActions
      });

      // then
      const modeler = instance.getModeler();

      const modelerCreatedEvent = getEvent(emittedEvents, 'bpmn.modeler.created');

      const {
        payload
      } = modelerCreatedEvent;

      expect(modelerCreatedEvent).to.exist;
      expect(payload.modeler).to.eql(modeler);
    });

  });


  describe('engine profile', function() {

    function expectEngineProfile(xml, engineProfile) {
      return async function() {

        // when
        const { instance } = await renderEditor(xml);

        // then
        expect(instance.getCached().engineProfile).to.eql(engineProfile);
      };
    }


    it('should show engine profile (no engine profile)', expectEngineProfile(noEngineProfileXML, {
      executionPlatform: 'Camunda Cloud',
      executionPlatformVersion: undefined
    }));


    it('should show engine profile (with namespace)', expectEngineProfile(namespaceEngineProfileXML, {
      executionPlatform: 'Camunda Cloud',
      executionPlatformVersion: undefined
    }));


    it('should show engine profile (Camunda Cloud 1.1.0)', expectEngineProfile(engineProfileXML, {
      executionPlatform: 'Camunda Cloud',
      executionPlatformVersion: '1.1.0'
    }));


    it('should show engine profile (Camunda Cloud 1.1)', expectEngineProfile(missingPatchEngineProfileXML, {
      executionPlatform: 'Camunda Cloud',
      executionPlatformVersion: '1.1.0'
    }));


    it('should show engine profile (Camunda Cloud 1.1.1)', expectEngineProfile(patchEngineProfileXML, {
      executionPlatform: 'Camunda Cloud',
      executionPlatformVersion: '1.1.1'
    }));


    it('should open unknown execution profile form as Camunda Cloud', async function() {

      // given
      const onImportSpy = spy();

      // when
      const { instance } = await renderEditor(unknownEngineProfileXML, {
        onImport: onImportSpy
      });

      // then
      expect(onImportSpy).to.have.been.calledOnce;
      expect(instance.getCached().engineProfile).to.eql({
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '7.15.0'
      });
    });


    it('should emit tab.engineProfileChanged event on import', async function() {

      // given
      const emitSpy = sinon.spy();

      // when
      await renderEditor(engineProfileXML, {
        emit: emitSpy
      });

      // then
      expect(emitSpy).to.have.been.calledWithMatch('tab.engineProfileChanged', {
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '1.1.0'
      });
    });


    it('should emit tab.engineProfileChanged event on set engine profile', async function() {

      // given
      const emitSpy = sinon.spy();

      const { instance } = await renderEditor(engineProfileXML, {
        emit: emitSpy
      });

      emitSpy.resetHistory();

      // when
      instance.engineProfile.set({
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '1.2.0'
      });

      // then
      expect(emitSpy).to.have.been.calledWithMatch('tab.engineProfileChanged', {
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '1.2.0'
      });
    });


    it('should NOT emit tab.engineProfileChanged event when engine profile unchanged', async function() {

      // given
      const emitSpy = sinon.spy();
      const cache = new Cache();

      const { unmount } = await renderEditor(engineProfileXML, {
        cache,
        emit: emitSpy,
        id: 'editor'
      });

      emitSpy.resetHistory();
      unmount();

      const { instance } = await renderEditor(engineProfileXML, {
        cache,
        emit: emitSpy,
        id: 'editor',
        waitForImport: false
      });

      // when
      instance.engineProfile.setCached({
        executionPlatform: 'Camunda Cloud',
        executionPlatformVersion: '1.1.0'
      });

      // then
      expect(emitSpy).not.to.have.been.calledWith('tab.engineProfileChanged');
    });

  });


  describe('new context pad', function() {

    it('should disable new context pad by default', async function() {

      // when
      const { instance } = await renderEditor(diagramXML);

      // then
      expect(instance).to.exist;
      expect(instance.getModeler().additionalModules).to.exist;
      expect(instance.getModeler().additionalModules).to.have.length(0);
    });


    it('should enable new context pad if enabled through setting or flag', async function() {

      // when
      const settings = {
        get: () => true,
      };

      const { instance } = await renderEditor(diagramXML, { settings });

      // then
      expect(instance).to.exist;
      expect(instance.getModeler().additionalModules).to.exist;
      expect(instance.getModeler().additionalModules).to.have.length(1);
    });

  });


  describe('FEEL expression evaluation', function() {

    [
      {
        name: 'successful connection',
        result: { success: true, response: { gatewayVersion: '8.9.0', protocol: 'rest' } },
        title: undefined
      },
      {
        name: 'failed connection',
        result: { success: false, reason: 'UNAUTHORIZED' },
        title: 'Credentials rejected'
      }
    ].forEach(({ name, result, title }) => {
      it(`should restore a ${ name } received while the diagram is unmounted`, async function() {

        // given
        const cache = new Cache();
        const eventBus = new EventEmitter();
        const tabId = 'tab';
        let currentStatus;
        const eventsContext = {
          subscribe: (event, listener) => {
            eventBus.on(event, listener);
            return { cancel: () => eventBus.off(event, listener) };
          },
          getConnectionStatus: sinon.spy(() => currentStatus)
        };
        const options = { cache, eventBus, eventsContext, tabId };
        const { instance, unmount } = await renderEditor(diagramXML, options);
        const { feelPlayground } = instance.getCached();

        currentStatus = { connection: { id: 'cluster' } };
        act(() => eventBus.emit('connectionManager.connectionCheckStarted', currentStatus));
        expect(feelPlayground.getConfig().evaluationUnavailable.title).to.equal('Checking connection');
        unmount();

        currentStatus = { ...currentStatus, ...result };
        eventBus.emit('connectionManager.connectionStatusChanged', currentStatus);
        expect(feelPlayground.getConfig().evaluationUnavailable.title).to.equal('Checking connection');

        // when
        const remounted = await renderEditor(diagramXML, { ...options, waitForImport: false });

        // then
        expect(remounted.instance.getCached().feelPlayground).to.equal(feelPlayground);
        expect(eventsContext.getConnectionStatus).to.have.been.calledWithExactly(tabId);
        expect(feelPlayground.getConfig().evaluationUnavailable?.title).to.equal(title);
        expect(typeof feelPlayground.getConfig().onEvaluate).to.equal(title ? 'undefined' : 'function');
      });
    });


    it('should clear a cached evaluator when no connection snapshot exists for the remounted tab', async function() {

      // given
      const cache = new Cache();
      const { instance, emit, unmount } = await renderEditor(diagramXML, { cache });
      const { feelPlayground } = instance.getCached();
      act(() => emit('connectionManager.connectionStatusChanged', {
        connection: { id: 'old-cluster' },
        success: true,
        response: { gatewayVersion: '8.9.0' }
      }));
      unmount();

      // when
      await renderEditor(diagramXML, {
        cache,
        waitForImport: false,
        tabId: 'other-tab',
        eventsContext: {
          subscribe: () => ({ cancel: () => {} }),
          getConnectionStatus: () => undefined
        }
      });

      // then
      expect(feelPlayground.getConfig().onEvaluate).not.to.exist;
      expect(feelPlayground.getConfig().evaluationUnavailable.title).to.equal('Loading connection');
    });


    it('should disable stale evaluation as soon as a new connection check starts', async function() {

      // given
      const { instance, emit } = await renderEditor(diagramXML);
      const { feelPlayground } = instance.getCached();
      act(() => emit('connectionManager.connectionStatusChanged', {
        connection: { id: 'old-cluster' },
        response: { gatewayVersion: '8.9.0' },
        success: true
      }));

      // when
      act(() => emit('connectionManager.connectionCheckStarted', {
        connection: { id: 'new-cluster' }
      }));

      // then
      expect(feelPlayground.getConfig()).to.eql({
        evaluationUnavailable: {
          title: 'Checking connection',
          message: 'Waiting for the Camunda connection check to finish.',
          action: undefined
        },
        onEvaluate: undefined
      });
    });


    it('should open the connection selector without closing the playground', async function() {

      // given
      const onAction = sinon.spy();
      const { instance, emit } = await renderEditor(diagramXML, { onAction });
      const { feelPlayground } = instance.getCached();
      const closeSpy = sinon.spy(instance.getModeler().get('feelPopup'), 'close');
      act(() => emit('connectionManager.connectionStatusChanged', {
        connection: { id: 'cluster' },
        success: false,
        reason: 'UNAUTHORIZED'
      }));

      // when
      feelPlayground.getConfig().evaluationUnavailable.action.onClick();

      // then
      expect(closeSpy).not.to.have.been.called;
      expect(onAction).to.have.been.calledWithExactly('open-connection-selector');
    });


    it('should stop listening for connection checks when unmounted', async function() {

      // given
      const { instance, emit, unmount } = await renderEditor(diagramXML);
      const { feelPlayground } = instance.getCached();
      const setConfigSpy = sinon.spy(feelPlayground, 'setConfig');
      unmount();

      // when
      emit('connectionManager.connectionCheckStarted', { connection: { id: 'cluster' } });
      emit('connectionManager.connectionStatusChanged', { success: false, reason: 'NO_CONFIG' });

      // then
      expect(setConfigSpy).not.to.have.been.called;
    });


    it('should update playground configuration when the connection changes', async function() {

      // given
      const { instance, emit } = await renderEditor(diagramXML);
      const { feelPlayground } = instance.getCached();
      const setConfigSpy = sinon.spy(feelPlayground, 'setConfig');

      // when
      act(() => emit('connectionManager.connectionStatusChanged', {
        connection: { id: 'cluster' },
        response: { gatewayVersion: '8.9.0' },
        success: true
      }));

      // then
      expect(setConfigSpy).to.have.been.calledOnce;
      expect(setConfigSpy.firstCall.args[0].onEvaluate).to.be.a('function');
    });


    it('should update playground file when the path changes', async function() {

      // given
      const { instance, rerender } = await renderEditor(diagramXML, {
        file: { path: '/tmp/source.bpmn' }
      });
      const { feelPlayground } = instance.getCached();
      const setFileSpy = sinon.spy(feelPlayground, 'setFile');

      // when
      rerender(diagramXML, {
        file: { path: '/tmp/copy.bpmn' }
      });

      // then
      await waitFor(() => {
        expect(setFileSpy).to.have.been.calledOnce;
      });
      expect(setFileSpy.firstCall.args[0]).to.eql({ path: '/tmp/copy.bpmn' });
    });

  });


  describe('Bottom Panel', function() {

    it('should show variable tab', async function() {
      const { getByText } = await renderEditor(diagramXML);

      // then
      await waitFor(() => {
        expect(getByText('Variables')).to.exist;
      });
    });

  });

});


// helpers //////////

async function renderEditor(xml, options = {}) {
  return await renderEditorHelper(BpmnEditor, xml, {
    deployment: new Deployment(),
    startInstance: new StartInstance(),
    zeebeApi: new ZeebeAPI(),
    ...options
  });
}

function getEvent(events, eventName) {
  return find(events, e => e.type === eventName);
}

function noop() {}

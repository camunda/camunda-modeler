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
import { match, stub } from 'sinon';
import React from 'react';

import TestContainer from 'mocha-test-container-support';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';

import { Linter } from '@camunda/linting/lib/Linter';

import BpmnModeler from '../../../src/app/tabs/cloud-bpmn/modeler/BpmnModeler';
import CredentialManager from '../../../src/app/tabs/cloud-bpmn/credential-manager/CredentialManager';
import LintingTab from '../../../src/app/panel/tabs/linting/LintingTab';
import Panel from '../../../src/app/panel/Panel';
import { SlotFillRoot } from '../../../src/app/slot-fill';
import DeploymentPluginOverlay from '../../../src/plugins/zeebe-plugin/deployment-plugin/DeploymentPluginOverlay';
import TaskTestingTab, {
  LINTING_ERRORS_TITLE
} from '../../../src/app/tabs/cloud-bpmn/side-panel/tabs/task-testing/TaskTestingTab';
import { EventsContext } from '../../../src/app/EventsContext';
import { Config, Deployment, StartInstance, ZeebeAPI } from '../../../src/app/__tests__/mocks';

import diagramXML from './diagram.bpmn';

const DEFAULT_OPTIONS = {
  exporter: {
    name: 'my-tool',
    version: '120-beta.100'
  },
  settings: {
    get: () => false,
  }
};

const ELEMENT_TEMPLATE = {
  $schema: 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
  name: 'Template 1',
  id: 'template-1',
  appliesTo: [ 'bpmn:StartEvent' ],
  properties: []
};


inlineCSS(require('camunda-bpmn-js/dist/assets/camunda-platform-modeler.css'));
inlineCSS(require('camunda-bpmn-js/dist/assets/element-template-chooser.css'));

inlineCSS(`
  .test-content-container {
    display: flex;
    flex-direction: row;
  }

  .modeler-container {
    height: 100%;
  }
`);


describe('BpmnModeler', function() {

  this.timeout(10000);

  let modelerContainer;

  beforeEach(function() {
    modelerContainer = document.createElement('div');
    modelerContainer.classList.add('modeler-container');

    const container = TestContainer.get(this);

    container.appendChild(modelerContainer);
  });


  it('should bootstrap', async function() {

    // when
    const modeler = await createModeler({
      container: modelerContainer
    });

    // then
    expect(modeler).to.exist;
  });


  describe('configuration reference integration', function() {

    async function createReferencingModeler(taskDefinition, options = {}) {
      const modeler = await createModeler({ container: modelerContainer, ...options });
      const modeling = modeler.get('modeling');
      const moddle = modeler.get('moddle');
      const task = modeling.createShape(
        { type: 'bpmn:ServiceTask' },
        { x: 350, y: 180 },
        modeler.get('canvas').getRootElement()
      );
      const input = moddle.create('zeebe:Input', {
        source: '=camunda.vars.env.TEST',
        target: 'credential'
      });
      const ioMapping = moddle.create('zeebe:IoMapping', { inputParameters: [ input ] });
      const values = taskDefinition
        ? [ moddle.create('zeebe:TaskDefinition', taskDefinition), ioMapping ]
        : [ ioMapping ];
      const extensionElements = moddle.create('bpmn:ExtensionElements', { values });
      modeling.updateProperties(task, { extensionElements });
      const { xml } = await modeler.saveXML();
      await modeler.importXML(xml);

      return { modeler, taskId: task.id };
    }

    function renderManager(modeler, zeebeApi) {
      return render(<CredentialManager
        modeler={ modeler }
        deployment={ { getConnectionForTab: async () => ({ id: 'cluster' }) } }
        file={ {} }
        tabId="tab"
        zeebeApi={ zeebeApi }
        onError={ ({ error }) => { throw error; } }
      />);
    }

    function createZeebeApi(probeResponse = { outcome: 'OK', data: { status: 'SUCCESS' } }) {
      return {
        createProbe: stub().resolves({ success: true, response: probeResponse }),
        getAuthorizations: stub().resolves({ success: true, response: { authorizationsEnabled: false, items: [] } }),
        searchClusterVariables: stub().resolves({ success: true, response: { items: [] } }),
        getClusterVariable: stub().resolves({
          success: true,
          response: {
            metadata: { configurationTemplate: 'test', configurationTemplateVersion: 1 }
          }
        })
      };
    }


    it('should resolve imported references and follow removal and undo with real modeler services', async function() {

      // given
      const { modeler, taskId } = await createReferencingModeler();
      const modeling = modeler.get('modeling');
      const { unmount } = renderManager(modeler, createZeebeApi());

      try {
        const instances = modeler.get('configurationInstances');
        await waitFor(() => expect(instances.getReferencedInstanceByName('TEST')).to.exist);

        // when
        modeling.removeShape(modeler.get('elementRegistry').get(taskId));

        // then
        expect(instances.getReferencedInstanceByName('TEST')).not.to.exist;

        // when
        modeler.get('commandStack').undo();

        // then
        await waitFor(() => expect(instances.getReferencedInstanceByName('TEST')).to.exist);
      } finally {
        unmount();
        modeler.destroy();
      }
    });


    it('should resolve a first reference added to a diagram without templates', async function() {

      // given
      const modeler = await createModeler({ container: modelerContainer });
      const zeebeApi = createZeebeApi();
      const { unmount } = renderManager(modeler, zeebeApi);
      const instances = modeler.get('configurationInstances');

      try {
        await waitFor(() => expect(instances.isAvailable()).to.be.true);

        const modeling = modeler.get('modeling');
        const moddle = modeler.get('moddle');
        const task = modeling.createShape(
          { type: 'bpmn:ServiceTask' },
          { x: 350, y: 180 },
          modeler.get('canvas').getRootElement()
        );
        const input = moddle.create('zeebe:Input', { source: '=camunda.vars.env.TEST', target: 'credential' });
        const ioMapping = moddle.create('zeebe:IoMapping', { inputParameters: [ input ] });

        // when
        modeling.updateProperties(task, {
          extensionElements: moddle.create('bpmn:ExtensionElements', { values: [ ioMapping ] })
        });

        // then
        await waitFor(() => expect(instances.getReferencedInstanceByName('TEST')).to.exist);

        // resolved without a reload
        expect(zeebeApi.searchClusterVariables).to.have.been.calledOnce;
      } finally {
        unmount();
        modeler.destroy();
      }
    });

    describe('connection validation', function() {

      const FAILURE = {
        outcome: 'OK',
        data: { status: 'FAILURE', code: 'UNAUTHORIZED', message: 'Invalid API token' }
      };

      let panelContainer;

      beforeEach(function() {
        panelContainer = document.createElement('div');

        modelerContainer.parentNode.appendChild(panelContainer);
      });


      /**
       * Choose a failing connection on a referencing task, as a user would.
       */
      async function chooseFailingConnection(taskDefinition) {
        const { modeler, taskId } = await createReferencingModeler(taskDefinition, {
          propertiesPanel: { parent: panelContainer }
        });
        const zeebeApi = createZeebeApi(FAILURE);
        const { unmount } = renderManager(modeler, zeebeApi);

        const task = modeler.get('elementRegistry').get(taskId);
        const input = getBusinessObject(task).extensionElements.values.find(
          value => value.$type === 'zeebe:IoMapping'
        ).inputParameters[0];

        await waitFor(() => {
          expect(modeler.get('configurationInstances').getReferencedInstanceByName('TEST')).to.exist;
        });

        modeler.get('modeling').updateModdleProperties(task, input, { source: '=camunda.vars.env.OTHER' });

        await waitFor(() => {
          expect(modeler.get('diagnostics').get({ source: 'configuration-validation' })).to.have.length(1);
        });

        return {
          modeler,
          task,
          zeebeApi,
          destroy() {
            unmount();
            modeler.destroy();
          }
        };
      }


      it('should show a failing chosen connection on the canvas and in the properties panel', async function() {

        // when
        const { modeler, task, zeebeApi, destroy } = await chooseFailingConnection();

        try {

          // then
          expect(zeebeApi.createProbe).to.have.been.calledOnceWith(
            match({ endpoint: { id: 'cluster' } }),
            { probeId: 'validate-configuration/test', input: '=camunda.vars.env.OTHER' }
          );

          // when
          modeler.get('diagnosticsCanvasMarkers').toggle(true);
          modeler.get('selection').select(task);

          // then
          const marker = modelerContainer.querySelector(
            `[data-container-id="${ task.id }"] .bjs-diagnostics-marker-warning`
          );

          expect(marker.closest('button').title).to.eql('Invalid API token');

          await waitFor(() => expect(panelContainer.textContent).to.include('Invalid API token'));
        } finally {
          destroy();
        }
      });


      it('should show a failing chosen connection in the problems panel', async function() {

        // given
        const { modeler, task, destroy } = await chooseFailingConnection();
        const diagnostics = modeler.get('diagnostics');

        const layout = { panel: { open: true, tab: 'linting' } };
        const onAction = (action, report) => action === 'showLintError' && diagnostics.show(report);

        try {

          // when
          const { container, unmount } = render(
            <SlotFillRoot>
              <Panel layout={ layout }>
                <LintingTab
                  layout={ layout }
                  diagnostics={ diagnostics.get() }
                  onAction={ onAction } />
              </Panel>
            </SlotFillRoot>
          );

          try {

            // then
            const item = within(container).getByText('Invalid API token').closest('.linting-tab-item');

            expect(item.classList.contains('linting-tab-item--warning')).to.be.true;

            // when
            fireEvent.click(item);

            // then
            expect(modeler.get('selection').get()).to.eql([ task ]);
          } finally {
            unmount();
          }
        } finally {
          destroy();
        }
      });


      it('should clear a failed probe after saving the corrected credential', async function() {

        // given
        const { modeler, task, zeebeApi, destroy } = await chooseFailingConnection();
        const diagnostics = modeler.get('diagnostics');
        const instances = modeler.get('configurationInstances');

        try {
          const templateErrors = [];
          modeler.on('elementTemplates.errors', ({ errors }) => templateErrors.push(...errors));

          modeler.get('elementTemplatesLoader').setTemplates([ {
            ...ELEMENT_TEMPLATE,
            configurationTemplates: [ {
              id: 'test',
              name: 'Test credential',
              kind: 'credential',
              version: 1,
              properties: [ {
                id: 'token',
                label: 'API token',
                type: 'String',
                binding: { type: 'property', name: 'token' }
              } ]
            } ]
          } ]);

          expect(templateErrors.map(error => error.message)).to.be.empty;
          expect(modeler.get('configurationTemplates').get('test', 1)).to.exist;

          zeebeApi.getClusterVariable.resolves({
            success: true,
            response: {
              value: { token: 'invalid' },
              metadata: { configurationTemplate: 'test', configurationTemplateVersion: 1 }
            }
          });
          zeebeApi.updateClusterVariable = stub().callsFake(async () => {
            zeebeApi.createProbe.resolves({
              success: true,
              response: { outcome: 'OK', data: { status: 'SUCCESS' } }
            });

            return { success: true };
          });

          modeler.get('diagnosticsCanvasMarkers').toggle(true);
          modeler.get('selection').select(task);

          const markerSelector = `[data-container-id="${ task.id }"] .bjs-diagnostics-marker-warning`;

          expect(modelerContainer.querySelector(markerSelector)).to.exist;

          modeler.get('eventBus').fire('configuration.edit', {
            element: task,
            configurationTemplate: 'test',
            configurationTemplateVersion: 1,
            instance: instances.getReferencedInstanceByName('OTHER')
          });

          await waitFor(() => expect(screen.getByRole('textbox', { name: /API token/ }).value).to.equal('invalid'));

          // when
          fireEvent.input(screen.getByRole('textbox', { name: /API token/ }), { target: { value: 'corrected' } });
          fireEvent.click(screen.getByRole('button', { name: 'Save' }));

          // then
          await waitFor(() => {
            expect(zeebeApi.updateClusterVariable).to.have.been.calledOnceWith(
              match({ endpoint: { id: 'cluster' } }),
              'OTHER',
              match({ value: { token: 'corrected' } })
            );
            expect(zeebeApi.createProbe).to.have.been.calledTwice;
            expect(diagnostics.get({ source: 'configuration-validation' })).to.be.empty;
            expect(modelerContainer.querySelector(markerSelector)).not.to.exist;
            expect(panelContainer.textContent).not.to.include('Invalid API token');
          });
        } finally {
          destroy();
        }
      });


      it('should not block deployment', async function() {

        // given
        const { modeler, task, destroy } = await chooseFailingConnection({ type: 'job' });

        const deployment = {
          getConnectionForTab: async () => ({ id: 'cluster' }),
          deploy: stub().resolves({ success: true, response: {} }),
          on() {},
          off() {}
        };

        try {

          // lint the diagram as the app does; the editor publishes all diagnostics
          const diagnostics = modeler.get('diagnostics');

          const { reports: lint, ruleErrors } = await new Linter({ modeler: 'desktop', type: 'cloud' }).lint(modeler.getDefinitions());

          diagnostics.set({ lint, 'lint-rule-errors': ruleErrors });

          const reports = diagnostics.get();

          // assume
          expect(reports.filter(({ severity }) => severity === 'error')).to.be.empty;
          expect(reports.filter(({ source }) => source === 'configuration-validation')).not.to.be.empty;

          // when
          const { rerender, unmount } = render(renderDeploymentOverlay(deployment, reports));

          try {

            // then
            expect(screen.queryByText(/Diagram has errors/)).not.to.exist;

            // when
            fireEvent.click(screen.getByRole('button', { name: 'Deploy' }));

            // then
            await waitFor(() => expect(deployment.deploy).to.have.been.calledOnce);

            // when
            rerender(renderDeploymentOverlay(deployment, [
              ...reports,
              { id: task.id, source: 'lint', severity: 'error', message: 'Lint error' }
            ]));

            // then
            // genuine lint errors are pointed out, as before
            expect(screen.getByText(/Diagram has errors/)).to.exist;
          } finally {
            unmount();
          }
        } finally {
          destroy();
        }
      });


      it('should not block task testing', async function() {

        // given
        const { modeler, task, destroy } = await chooseFailingConnection();

        modeler.get('selection').select(task);

        try {

          // when
          const { rerender, unmount } = render(renderTaskTestingTab(modeler, modeler.get('diagnostics').get()));

          try {

            // then
            const execute = await screen.findByRole('button', { name: 'Execute' });

            await waitFor(() => expect(execute.disabled).to.be.false);
            expect(screen.queryByText(LINTING_ERRORS_TITLE)).not.to.exist;

            // when
            rerender(renderTaskTestingTab(modeler, [
              ...modeler.get('diagnostics').get(),
              { id: task.id, source: 'lint', severity: 'error', message: 'Lint error' }
            ]));

            // then
            // genuine lint errors still block
            await waitFor(() => expect(screen.getByText(LINTING_ERRORS_TITLE)).to.exist);
          } finally {
            unmount();
          }
        } finally {
          destroy();
        }
      });

    });

  });


  describe('lint diagnostics', function() {

    const report = {
      id: 'StartEvent_1',
      message: 'Lint problem',
      severity: 'error',
      rule: 'some-rule'
    };


    it('should show lint markers only while markers are visible', async function() {

      // given
      const modeler = await createModeler({
        container: modelerContainer,
        diagnosticsCanvasMarkers: { visible: false }
      });
      const diagnostics = modeler.get('diagnostics');

      const getMarker = () => modelerContainer.querySelector(
        '[data-container-id="StartEvent_1"] .bjs-diagnostics-marker-error'
      );

      diagnostics.set('lint', [ report ]);

      // assume
      expect(getMarker()).not.to.exist;
      expect(diagnostics.get({ source: 'lint' })).to.have.length(1);

      // when
      modeler.get('diagnosticsCanvasMarkers').toggle(true);

      // then
      expect(getMarker()).to.exist;

      // when
      modeler.get('diagnosticsCanvasMarkers').toggle(false);

      // then
      expect(getMarker()).not.to.exist;
    });


    it('should replace both lint sources atomically and safely show rule errors', async function() {

      // given
      const modeler = await createModeler({ container: modelerContainer });
      const diagnostics = modeler.get('diagnostics');
      const ruleError = { rule: 'broken-rule', message: 'Failed', severity: 'warning' };
      const snapshots = [];

      modeler.on('diagnostics.changed', () => snapshots.push(diagnostics.get()));

      // when
      diagnostics.set({ lint: [ report ], 'lint-rule-errors': [ ruleError ] });
      diagnostics.show(diagnostics.get({ source: 'lint-rule-errors' })[0]);

      // then
      expect(snapshots).to.eql([ [
        { ...report, source: 'lint' },
        { ...ruleError, source: 'lint-rule-errors' }
      ] ]);

      // when
      diagnostics.set({ lint: [], 'lint-rule-errors': [] });

      // then
      expect(snapshots).to.have.length(2);
      expect(snapshots[1]).to.be.empty;
    });


    it('should show lint errors', async function() {

      // given
      const modeler = await createModeler({ container: modelerContainer });

      // when
      modeler.get('diagnostics').show(report);

      // then
      expect(modeler.get('selection').get()).to.eql([
        modeler.get('elementRegistry').get('StartEvent_1')
      ]);
    });

  });


  describe('new context pad', function() {

    it('should disable new context pad by default', async function() {

      // when
      const modeler = await createModeler();

      // then
      expect(modeler.get('improvedCanvas', false)).not.to.exist;
    });


    it('should enable new context pad if enabled through flag or setting', async function() {

      // when
      const settings = {
        get: () => true
      };

      const modeler = await createModeler({ settings });

      // then
      expect(modeler.get('improvedCanvas', false)).to.exist;
    });


    it('should not fail when append element is triggered', async function() {

      // when
      const settings = {
        get: () => true
      };

      const modeler = await createModeler({ settings });

      // then
      const editorActions = modeler.get('editorActions'),
            event = new KeyboardEvent('keydown', { target: modelerContainer });

      expect(() => editorActions.trigger('appendElement', event)).not.to.throw();
    });

  });


  describe('element template chooser', function() {

    it('should open chooser on <elementTemplates.select>', async function() {

      // given
      const modeler = await createModeler({ container: modelerContainer });

      const eventBus = modeler.get('eventBus'),
            popupMenu = modeler.get('popupMenu'),
            elementRegistry = modeler.get('elementRegistry');

      const element = elementRegistry.get('StartEvent_1');

      // when
      eventBus.fire('elementTemplates.select', { element });

      // then
      await waitFor(() => {
        expect(popupMenu.isOpen()).to.be.true;
      });
    });


    it('should apply chosen element template', async function() {

      // given
      const modeler = await createModeler({ container: modelerContainer });

      const eventBus = modeler.get('eventBus'),
            elementTemplates = modeler.get('elementTemplates'),
            elementRegistry = modeler.get('elementRegistry');

      const element = elementRegistry.get('StartEvent_1');

      const template = elementTemplates.get('template-1');

      // when
      eventBus.fire('elementTemplates.select', { element });
      eventBus.fire('elementTemplateChooser.chosen', { element, template });

      // then
      await waitFor(() => {
        expect(getBusinessObject(element).get('modelerTemplate')).to.eql('template-1');
      });
    });

  });


  describe('element templates - engine compatibility', function() {

    // cf. https://docs.camunda.io/docs/components/modeler/element-templates/template-metadata/#engine-compatibility-engines
    // and https://github.com/camunda/camunda-modeler/issues/6071

    const SCHEMA = 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json';

    // the desktop modeler advertises itself as `camundaDesktopModeler` (cf.
    // BpmnEditor#createCachedState); `camunda` is intentionally not provided at
    // load time (it is only added on engine-profile change)
    const HOST_ENGINES = {
      camundaDesktopModeler: '5.30.0'
    };

    // schema-VALID, no engines => compatible with any host
    const VALID_COMPATIBLE = {
      $schema: SCHEMA,
      name: 'Valid Compatible',
      id: 'valid.compatible',
      appliesTo: [ 'bpmn:Task' ],
      properties: [
        {
          label: 'Name',
          type: 'String',
          binding: {
            type: 'property',
            name: 'name'
          }
        }
      ]
    };

    // schema-INVALID (`optional` not supported for property binding), compatible
    const INVALID_COMPATIBLE = {
      $schema: SCHEMA,
      name: 'Invalid Compatible',
      id: 'invalid.compatible',
      appliesTo: [ 'bpmn:Task' ],
      properties: [
        {
          type: 'String',
          optional: true,
          binding: {
            type: 'property',
            name: 'name'
          }
        }
      ]
    };

    // schema-INVALID + INCOMPATIBLE: authored for a newer desktop modeler than
    // the host provides (the #6071 scenario)
    const INVALID_INCOMPATIBLE = {
      ...INVALID_COMPATIBLE,
      name: 'Invalid Incompatible',
      id: 'invalid.incompatible',
      engines: {
        camundaDesktopModeler: '>=999.0.0'
      }
    };

    // schema-VALID, declares only a `camunda` engine which the host does not
    // provide at load => the engine key is ignored => compatible
    const VALID_CAMUNDA_ONLY = {
      $schema: SCHEMA,
      name: 'Valid Camunda Only',
      id: 'valid.camunda-only',
      engines: {
        camunda: '>=8.6'
      },
      appliesTo: [ 'bpmn:Task' ],
      properties: []
    };

    async function loadTemplates(templates) {

      // given
      const modeler = await createModeler({
        container: modelerContainer,
        elementTemplates: { engines: HOST_ENGINES },
        templates: []
      });

      const elementTemplates = modeler.get('elementTemplates'),
            elementTemplatesLoader = modeler.get('elementTemplatesLoader'),
            eventBus = modeler.get('eventBus');

      let reportedErrors = null;

      eventBus.on('elementTemplates.errors', (event) => {
        reportedErrors = event.errors;
      });

      // when
      elementTemplatesLoader.setTemplates(templates);

      return { modeler, elementTemplates, reportedErrors };
    }


    it('should silently ignore an engine-incompatible template', async function() {

      // when
      const { elementTemplates, reportedErrors } = await loadTemplates([ INVALID_INCOMPATIBLE ]);

      // then
      expect(reportedErrors).to.be.null;

      expect(elementTemplates.getAll()).to.be.empty;
    });


    it('should still report errors for an engine-compatible invalid template', async function() {

      // when
      const { elementTemplates, reportedErrors } = await loadTemplates([ INVALID_COMPATIBLE ]);

      // then
      expect(reportedErrors).not.to.be.empty;

      expect(elementTemplates.getAll()).to.be.empty;
    });


    it('should load an engine-compatible valid template', async function() {

      // when
      const { elementTemplates, reportedErrors } = await loadTemplates([ VALID_COMPATIBLE ]);

      // then
      expect(reportedErrors).to.be.null;

      const loaded = elementTemplates.getAll();

      expect(loaded).to.have.length(1);
      expect(loaded[0].id).to.eql('valid.compatible');
    });


    it('should treat a template with only a not-provided engine as compatible', async function() {

      // when
      const { elementTemplates, reportedErrors } = await loadTemplates([ VALID_CAMUNDA_ONLY ]);

      // then
      expect(reportedErrors).to.be.null;

      expect(elementTemplates.get('valid.camunda-only')).to.exist;
    });

  });

});

// helpers //////////

/**
 * Create modeler and wait for modeler and overview import to finish before returning modeler.
 *
 * @param {Object} [options]
 */
async function createModeler(options = {}) {
  const {
    templates = [ ELEMENT_TEMPLATE ],
    ...modelerOptions
  } = options;

  const modeler = new BpmnModeler({
    ...DEFAULT_OPTIONS,
    ...modelerOptions
  });

  await modeler.importXML(diagramXML);

  modeler.get('elementTemplatesLoader').setTemplates(templates);

  return modeler;
}

function renderDeploymentOverlay(deployment, diagnostics) {
  return (
    <DeploymentPluginOverlay
      _getFromApp={ prop => prop === 'getDiagnostics' ? () => diagnostics : undefined }
      activeTab={ { id: 'tab', type: 'cloud-bpmn', file: { path: 'foo.bpmn' } } }
      anchor={ document.body }
      connectionCheckResult={ { success: true } }
      deployment={ deployment }
      displayNotification={ () => {} }
      getResourceConfigs={ () => [] }
      getSuccessNotification={ () => ({}) }
      log={ () => {} }
      onClose={ () => {} }
      triggerAction={ () => {} }
      emit={ () => {} } />
  );
}

function renderTaskTestingTab(modeler, diagnostics) {
  const connectionCheckResult = {
    success: true,
    response: { protocol: 'rest', gatewayVersion: '8.8.0' }
  };

  const subscribe = (event, listener) => {
    if (event === 'connectionManager.connectionStatusChanged') {
      setTimeout(() => listener(connectionCheckResult), 0);
    }

    return { cancel() {} };
  };

  return (
    <EventsContext.Provider value={ { subscribe, emit() {} } }>
      <TaskTestingTab
        deployment={ new Deployment({
          getConnectionForTab: () => ({
            targetType: 'camundaCloud',
            camundaCloudClusterUrl: 'https://yyy-1.zeebe.example.io/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'
          })
        }) }
        startInstance={ new StartInstance() }
        zeebeApi={ new ZeebeAPI({ checkConnection: () => connectionCheckResult }) }
        diagnostics={ diagnostics }
        injector={ modeler.get('injector') }
        file={ { path: 'foo.bpmn' } }
        config={ new Config({
          getForFile: (file, key) => key === 'taskTesting' ? { input: {}, output: {} } : undefined
        }) }
        onAction={ () => {} } />
    </EventsContext.Provider>
  );
}

function inlineCSS(css) {
  var head = document.head || document.getElementsByTagName('head')[ 0 ],
      style = document.createElement('style');

  style.type = 'text/css';

  if (style.styleSheet) {
    style.styleSheet.cssText = css;
  } else {
    style.appendChild(document.createTextNode(css));
  }

  head.appendChild(style);
}

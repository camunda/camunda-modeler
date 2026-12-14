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
import { stub } from 'sinon';
import React from 'react';

import TestContainer from 'mocha-test-container-support';

import { render, waitFor } from '@testing-library/react';

import { getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';

import BpmnModeler from '../../../src/app/tabs/cloud-bpmn/modeler/BpmnModeler';
import CredentialManager from '../../../src/app/tabs/cloud-bpmn/credential-manager/CredentialManager';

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

    async function createReferencingModeler() {
      const modeler = await createModeler({ container: modelerContainer });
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
      const extensionElements = moddle.create('bpmn:ExtensionElements', { values: [ ioMapping ] });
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

    function createZeebeApi() {
      return {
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

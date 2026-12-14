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
import TestContainer from 'mocha-test-container-support';

import BpmnModeler from '../../../src/app/tabs/bpmn/modeler/BpmnModeler';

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


inlineCSS(require('camunda-bpmn-js/dist/assets/camunda-platform-modeler.css'));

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


  describe('linting', function() {

    const report = {
      id: 'StartEvent_1',
      message: 'Lint problem',
      severity: 'error',
      rule: 'some-rule'
    };

    const getMarker = () => document.querySelector(
      '[data-container-id="StartEvent_1"] .bjs-diagnostics-marker-error'
    );


    it('should show lint markers only while markers are visible', async function() {

      // given
      const modeler = await createModeler({
        container: modelerContainer,
        diagnosticsCanvasMarkers: { visible: false }
      });
      const diagnostics = modeler.get('diagnostics');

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

});

// helpers //////////

/**
 * Create modeler and wait for modeler and overview import to finish before returning modeler.
 *
 * @param {Object} [options]
 */
async function createModeler(options = {}) {
  const modeler = new BpmnModeler({
    ...DEFAULT_OPTIONS,
    ...options
  });

  return modeler.importXML(diagramXML).then(() => modeler);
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

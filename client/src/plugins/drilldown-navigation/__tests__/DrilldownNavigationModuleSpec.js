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

import sinon from 'sinon';

import Viewer from 'bpmn-js/lib/Viewer';

import SelectionModule from 'diagram-js/lib/features/selection';

import zeebeModdle from 'zeebe-bpmn-moddle/resources/zeebe.json';

import DrilldownNavigationModule from '../modeler';

import diagramXML from './drilldown.bpmn';


describe('plugins/drilldown-navigation - modeler', function() {

  let container, viewer, connector;

  beforeEach(async function() {
    container = document.createElement('div');
    container.style.height = '500px';

    document.body.appendChild(container);

    connector = {
      getTrail: sinon.stub().returns([]),
      resolveLink: sinon.spy(({ id }) => id === 'Packing' ? { name: 'Packing', fileName: 'packing.bpmn' } : null),
      openLink: sinon.spy(),
      openCrumb: sinon.spy(),
      getPreview: sinon.stub().returns(null),
      rootChanged: sinon.spy()
    };

    viewer = new Viewer({
      container,
      additionalModules: [
        SelectionModule,
        DrilldownNavigationModule
      ],
      moddleExtensions: {
        zeebe: zeebeModdle
      },
      drilldownNavigation: connector
    });

    await viewer.importXML(diagramXML);
  });

  afterEach(function() {
    viewer.destroy();
    container.remove();
  });

  function get(name) {
    return viewer.get(name);
  }

  function getCrumbs() {
    return [ ...container.querySelectorAll('.bjs-breadcrumbs .bjs-crumb') ];
  }


  describe('going up', function() {

    it('should select the element we came from', function() {

      // given
      const canvas = get('canvas');

      canvas.setRootElement(canvas.findRoot('SubProcess_1_plane'));

      // when
      canvas.setRootElement(canvas.findRoot('Process_1'));

      // then
      const subProcess = get('elementRegistry').get('SubProcess_1');

      expect(get('selection').get()).to.eql([ subProcess ]);
    });


    it('should bring the element we came from into view', function() {

      // given
      const canvas = get('canvas');

      canvas.setRootElement(canvas.findRoot('SubProcess_1_plane'));

      // when
      canvas.setRootElement(canvas.findRoot('Process_1'));

      // then
      const viewbox = canvas.viewbox();

      expect(viewbox.x).to.be.below(2000);
      expect(viewbox.x + viewbox.width).to.be.above(2100);
    });

  });


  describe('breadcrumbs', function() {

    it('should show the levels in other files we came from', function() {

      // given
      const crumb = { path: 'order.bpmn', fileName: 'order.bpmn', rootId: 'Process_Order', name: 'Order', entryId: 'Call' };

      connector.getTrail.returns([ crumb ]);

      // when
      get('parentContext').trailChanged();

      // then
      expect(getCrumbs().map(crumb => crumb.textContent)).to.eql([ 'Order', 'Order' ]);
      expect(get('canvas').getContainer().classList.contains('bjs-breadcrumbs-shown')).to.be.true;

      // and when
      getCrumbs()[ 0 ].click();

      // then
      expect(connector.openCrumb).to.have.been.calledOnceWith(crumb);
    });


    it('should render a preview of a level, highlighting the way down', function() {

      // when
      const svg = get('planePreview').render('Process_1', 'SubProcess_1');

      // then
      expect(svg.querySelector('[data-element-id="Task_1"]')).to.exist;
      expect(svg.querySelector('.dn-preview-highlight').getAttribute('data-element-id')).to.eql('SubProcess_1');
    });

  });


  describe('linked resources', function() {

    function getDrilldown(id) {
      return get('overlays').get({ element: id, type: 'linked-drilldown' })[ 0 ];
    }


    it('should offer to drill down into a resolved link', function() {

      // then
      expect(getDrilldown('CallActivity_1')).to.exist;
      expect(getDrilldown('CallActivity_1').html.title).to.eql('Open Packing (packing.bpmn)');

      expect(getDrilldown('CallActivity_2'), 'unresolved').not.to.exist;
      expect(getDrilldown('BusinessRuleTask_1'), 'expression').not.to.exist;
    });


    it('should drill down, passing the levels we leave', function() {

      // when
      getDrilldown('CallActivity_1').html.click();

      // then
      expect(connector.openLink).to.have.been.calledOnce;

      const [ link, from ] = connector.openLink.firstCall.args;

      expect(link).to.eql({ type: 'bpmn', id: 'Packing' });
      expect(from.map(({ rootId, name, entryId }) => ({ rootId, name, entryId }))).to.eql([
        { rootId: 'Process_1', name: 'Order', entryId: 'SubProcess_1' },
        { rootId: 'SubProcess_1_plane', name: 'Ship', entryId: 'CallActivity_1' }
      ]);
    });

  });


  it('should show a level by ID, selecting the way down', function() {

    // when
    get('parentContext').show('SubProcess_1_plane', 'CallActivity_1');

    // then
    expect(get('canvas').getRootElement().id).to.eql('SubProcess_1_plane');
    expect(get('selection').get().map(e => e.id)).to.eql([ 'CallActivity_1' ]);
    expect(connector.rootChanged).to.have.been.calledWith('SubProcess_1_plane');
  });

});

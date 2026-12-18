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

import DrilldownNavigator from '../DrilldownNavigator';

const TABS = [
  { id: 'order', file: { path: '/order.bpmn', name: 'order.bpmn' } },
  { id: 'packing', file: { path: '/packing.bpmn', name: 'packing.bpmn' } }
];

const ITEMS = [
  { file: TABS[ 0 ].file, metadata: { type: 'bpmn', processes: [ { id: 'Order', name: 'Order' } ] } },
  { file: TABS[ 1 ].file, metadata: { type: 'bpmn', processes: [ { id: 'Packing', name: 'Packing' } ] } }
];

const FROM = [
  { rootId: 'Order', name: 'Order', entryId: 'Sub' },
  { rootId: 'Sub_plane', name: 'Ship', entryId: 'Call' }
];


describe('plugins/drilldown-navigation - DrilldownNavigator', function() {

  let navigator, editors;

  beforeEach(function() {
    editors = {
      order: createEditor('Order'),
      packing: createEditor('Packing')
    };

    navigator = new DrilldownNavigator({
      openFile: async path => {
        const tab = TABS.find(tab => tab.file.path === path);

        navigator.locationChanged(tab.id, editors[ tab.id ].getLocation());

        return tab;
      }
    });

    navigator.setTabs(TABS);
    navigator.setItems(ITEMS);

    navigator.registerEditor('order', editors.order);
    navigator.registerEditor('packing', editors.packing);
  });


  it('should resolve a link', function() {

    // then
    expect(navigator.resolveLink({ type: 'bpmn', id: 'Packing' })).to.eql({
      path: '/packing.bpmn',
      fileName: 'packing.bpmn',
      name: 'Packing'
    });

    expect(navigator.resolveLink({ type: 'dmn', id: 'Packing' })).to.be.null;
  });


  it('should drill down, keeping the levels we left as trail', async function() {

    // when
    await navigator.openLink('order', { type: 'bpmn', id: 'Packing' }, FROM);

    // then
    expect(editors.packing.show).to.have.been.calledWith('Packing');

    expect(navigator.getTrail('packing')).to.eql([
      { path: '/order.bpmn', fileName: 'order.bpmn', ...FROM[ 0 ] },
      { path: '/order.bpmn', fileName: 'order.bpmn', ...FROM[ 1 ] }
    ]);
  });


  it('should go up the trail when drilling into a level we came from', async function() {

    // given
    await navigator.openLink('order', { type: 'bpmn', id: 'Packing' }, FROM);

    // when
    await navigator.openLink('packing', { type: 'bpmn', id: 'Order' }, [
      { rootId: 'Packing', name: 'Packing', entryId: 'CallOrder' }
    ]);

    // then
    expect(navigator.getTrail('order')).to.eql([]);
  });


  it('should go back and forth', async function() {

    // given
    await navigator.openLink('order', { type: 'bpmn', id: 'Packing' }, FROM);

    // when
    await navigator.back();

    // then
    expect(editors.order.show).to.have.been.calledWith('Sub_plane', 'Call');

    // and when
    await navigator.forward();

    // then
    expect(editors.packing.show).to.have.been.calledTwice;
    expect(navigator.canGoForward()).to.be.false;
  });

});


// helpers //////////

function createEditor(rootId) {
  return {
    show: sinon.spy(),
    getLocation: () => ({ rootId }),
    setTrail: sinon.spy(),
    whenReady: () => Promise.resolve()
  };
}

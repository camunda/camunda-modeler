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

import ResourceTrails from '../ResourceTrails';

const PARENT = { path: '/project/parent.bpmn', name: 'parent.bpmn' };
const CHILD = { path: '/project/child.bpmn', name: 'child.bpmn' };
const GRANDCHILD = { path: '/project/grandchild.dmn', name: 'grandchild.dmn' };


describe('ResourceTrails', function() {

  let trails;

  beforeEach(function() {
    trails = new ResourceTrails();
  });


  it('should be empty by default', function() {

    // then
    expect(trails.get(CHILD.path)).to.eql([]);
  });


  it('should record drilldown', function() {

    // when
    trails.drilldown({
      from: PARENT,
      to: CHILD.path,
      element: { id: 'CallActivity_1', name: 'Call child' }
    });

    // then
    expect(trails.get(CHILD.path)).to.eql([
      { path: PARENT.path, name: 'parent.bpmn', elementId: 'CallActivity_1', elementName: 'Call child' }
    ]);
  });


  it('should fall back to element ID as name', function() {

    // when
    trails.drilldown({ from: PARENT, to: CHILD.path, element: { id: 'CallActivity_1' } });

    // then
    expect(trails.get(CHILD.path)[0].elementName).to.eql('CallActivity_1');
  });


  it('should chain drilldowns', function() {

    // when
    trails.drilldown({ from: PARENT, to: CHILD.path, element: { id: 'CallActivity_1' } });
    trails.drilldown({ from: CHILD, to: GRANDCHILD.path, element: { id: 'BusinessRuleTask_1' } });

    // then
    expect(trails.get(GRANDCHILD.path).map(crumb => crumb.path)).to.eql([
      PARENT.path,
      CHILD.path
    ]);
  });


  it('should replace existing trail', function() {

    // given
    trails.drilldown({ from: PARENT, to: GRANDCHILD.path, element: { id: 'BusinessRuleTask_1' } });

    // when
    trails.drilldown({ from: CHILD, to: GRANDCHILD.path, element: { id: 'BusinessRuleTask_2' } });

    // then
    expect(trails.get(GRANDCHILD.path).map(crumb => crumb.path)).to.eql([ CHILD.path ]);
  });


  it('should move up the trail on cycle', function() {

    // given
    trails.drilldown({ from: PARENT, to: CHILD.path, element: { id: 'CallActivity_1' } });
    trails.drilldown({ from: CHILD, to: GRANDCHILD.path, element: { id: 'CallActivity_2' } });

    // when
    trails.drilldown({ from: GRANDCHILD, to: CHILD.path, element: { id: 'CallActivity_3' } });

    // then
    expect(trails.get(CHILD.path).map(crumb => crumb.path)).to.eql([ PARENT.path ]);
  });


  it('should forget trail when drilling back into root', function() {

    // given
    trails.drilldown({ from: PARENT, to: CHILD.path, element: { id: 'CallActivity_1' } });

    // when
    trails.drilldown({ from: CHILD, to: PARENT.path, element: { id: 'CallActivity_2' } });

    // then
    expect(trails.get(PARENT.path)).to.eql([]);
  });


  it('should ignore drilldown into same file', function() {

    // when
    trails.drilldown({ from: PARENT, to: PARENT.path, element: { id: 'CallActivity_1' } });

    // then
    expect(trails.get(PARENT.path)).to.eql([]);
  });


  it('should ignore drilldown from unsaved file', function() {

    // when
    trails.drilldown({ from: { path: null, name: 'diagram_1.bpmn' }, to: CHILD.path, element: { id: 'CallActivity_1' } });

    // then
    expect(trails.get(CHILD.path)).to.eql([]);
  });


  it('should prune trails of closed files', function() {

    // given
    trails.drilldown({ from: PARENT, to: CHILD.path, element: { id: 'CallActivity_1' } });
    trails.drilldown({ from: CHILD, to: GRANDCHILD.path, element: { id: 'BusinessRuleTask_1' } });

    // when
    trails.prune([ PARENT.path, GRANDCHILD.path ]);

    // then
    expect(trails.get(CHILD.path)).to.eql([]);
    expect(trails.get(GRANDCHILD.path)).to.have.length(2);
  });

});

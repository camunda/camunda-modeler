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

import React from 'react';

import { fireEvent, render } from '@testing-library/react';

import ResourceBreadcrumbs from '../ResourceBreadcrumbs';

const TRAIL = [
  { path: '/project/parent.bpmn', name: 'parent.bpmn', elementId: 'CallActivity_1', elementName: 'Call child' },
  { path: '/project/child.bpmn', name: 'child.bpmn', elementId: 'BusinessRuleTask_1', elementName: 'Decide' }
];


describe('<ResourceBreadcrumbs>', function() {

  it('should render trail', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    const crumbs = Array.from(container.querySelectorAll('li')).map(li => li.textContent);

    expect(crumbs).to.eql([ 'parent.bpmn', 'Call child', 'child.bpmn', 'Decide', 'decision.dmn' ]);
  });


  it('should mark current file', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    expect(container.querySelector('[aria-current="page"]').textContent).to.eql('decision.dmn');
  });


  it('should render nothing without trail', function() {

    // when
    const { container } = renderBreadcrumbs({ trail: [] });

    // then
    expect(container.innerHTML).to.eql('');
  });


  it('should open file', function() {

    // given
    const onOpen = sinon.spy();

    const { getByText } = renderBreadcrumbs({ onOpen });

    // when
    fireEvent.click(getByText('child.bpmn'));

    // then
    expect(onOpen).to.have.been.calledOnceWith(TRAIL[1]);
  });


  it('should open element', function() {

    // given
    const onOpenElement = sinon.spy();

    const { getByText } = renderBreadcrumbs({ onOpenElement });

    // when
    fireEvent.click(getByText('Call child'));

    // then
    expect(onOpenElement).to.have.been.calledOnceWith(TRAIL[0]);
  });

});


// helpers //////////

function renderBreadcrumbs(props = {}) {
  return render(
    <ResourceBreadcrumbs
      trail={ TRAIL }
      current="decision.dmn"
      onOpen={ () => {} }
      onOpenElement={ () => {} }
      { ...props }
    />
  );
}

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

const LONG_TRAIL = [
  { path: '/project/a.bpmn', name: 'a.bpmn', elementId: 'A', elementName: 'Call b' },
  { path: '/project/b.bpmn', name: 'b.bpmn', elementId: 'B', elementName: 'Call c' },
  { path: '/project/c.bpmn', name: 'c.bpmn', elementId: 'C', elementName: 'Call d' }
];


describe('<ResourceBreadcrumbs>', function() {

  it('should render trail', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    expect(getLabels(container)).to.eql([ 'parent', 'Call child', 'child', 'Decide', 'decision' ]);
  });


  it('should group file with linked element', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    const [ first ] = container.querySelectorAll('li');

    expect(first.querySelector('.crumb-file').textContent).to.eql('parent');
    expect(first.querySelector('.crumb-element').textContent).to.eql('Call child');
  });


  it('should show file type icons', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    expect(container.querySelectorAll('.crumb-file .crumb-icon')).to.have.length(2);
    expect(container.querySelector('.crumb-current .crumb-icon')).to.exist;
  });


  it('should keep unknown extension', function() {

    // when
    const { container } = renderBreadcrumbs({ current: 'notes.txt' });

    // then
    expect(container.querySelector('[aria-current="page"]').textContent).to.eql('notes.txt');
  });


  it('should mark current file', function() {

    // when
    const { container } = renderBreadcrumbs();

    // then
    expect(container.querySelector('[aria-current="page"]').textContent).to.eql('decision');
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
    fireEvent.click(getByText('child'));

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


  describe('long trail', function() {

    it('should collapse middle', function() {

      // when
      const { container } = renderBreadcrumbs({ trail: LONG_TRAIL });

      // then
      expect(getLabels(container)).to.eql([ 'a', 'Call b', 'c', 'Call d', 'decision' ]);
      expect(container.querySelector('.crumb-more')).to.exist;
    });


    it('should expand on click', function() {

      // given
      const { container } = renderBreadcrumbs({ trail: LONG_TRAIL });

      // when
      fireEvent.click(container.querySelector('.crumb-more'));

      // then
      expect(getLabels(container)).to.eql([ 'a', 'Call b', 'b', 'Call c', 'c', 'Call d', 'decision' ]);
      expect(container.querySelector('.crumb-more')).not.to.exist;
    });


    it('should collapse again when trail changes', function() {

      // given
      const { container, rerender } = renderBreadcrumbs({ trail: LONG_TRAIL });

      fireEvent.click(container.querySelector('.crumb-more'));

      // when
      rerender(createBreadcrumbs({ trail: [ ...LONG_TRAIL ] }));

      // then
      expect(container.querySelector('.crumb-more')).to.exist;
    });

  });

});


// helpers //////////

function createBreadcrumbs(props = {}) {
  return (
    <ResourceBreadcrumbs
      trail={ TRAIL }
      current="decision.dmn"
      onOpen={ () => {} }
      onOpenElement={ () => {} }
      { ...props }
    />
  );
}

function renderBreadcrumbs(props) {
  return render(createBreadcrumbs(props));
}

function getLabels(container) {
  return Array.from(container.querySelectorAll('.crumb-label')).map(label => label.textContent);
}

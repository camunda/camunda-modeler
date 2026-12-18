/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';

import { renderCrumbs } from '../crumbs';

const OPEN_CLASS = 'bjs-breadcrumbs-shown';

/**
 * Breadcrumbs that show the levels above the active one, including levels in
 * other files the user drilled down from. Replaces the bpmn-js breadcrumbs.
 */
export default function ContextBreadcrumbs(eventBus, canvas, parentContext, planePreview) {
  const container = canvas.getContainer();

  const list = document.createElement('ul');

  list.className = 'bjs-breadcrumbs';

  container.appendChild(list);

  let path = [];

  function update() {
    path = parentContext.getPath();

    const trail = parentContext.getTrail();

    const connector = parentContext.getConnector();

    const crumbs = [
      ...trail.map((crumb, index) => ({
        name: crumb.name,
        title: `${ crumb.name } (${ crumb.fileName })`,
        external: true,
        fileStart: index === 0 || trail[ index - 1 ].path !== crumb.path,
        onClick: () => connector.openCrumb(crumb),
        getPreview: () => connector.getPreview(crumb)
      })),
      ...path.map((crumb, index) => ({
        name: crumb.name,
        current: index === path.length - 1,
        fileStart: trail.length > 0 && index === 0,
        onClick: () => canvas.setRootElement(crumb.root),
        getPreview: () => planePreview.render(crumb.rootId, crumb.entryId)
      }))
    ];

    container.classList.toggle(OPEN_CLASS, crumbs.length > 1);

    renderCrumbs(list, crumbs);
  }

  eventBus.on([ 'root.set', 'parentContext.changed' ], update);

  eventBus.on('element.changed', ({ element }) => {
    const businessObject = getBusinessObject(element);

    if (path.some(crumb => crumb.businessObject === businessObject)) {
      update();
    }
  });
}

ContextBreadcrumbs.$inject = [
  'eventBus',
  'canvas',
  'parentContext',
  'planePreview'
];

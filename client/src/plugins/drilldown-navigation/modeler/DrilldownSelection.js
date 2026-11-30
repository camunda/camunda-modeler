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

const LOW_PRIORITY = 500;

/**
 * When going up a level, select the element we came from and bring it into
 * view, so it is clear where we were.
 */
export default function DrilldownSelection(eventBus, canvas, elementRegistry, parentContext) {

  let previousRoot = null;

  eventBus.on('root.set', LOW_PRIORITY, ({ element: root }) => {
    const entry = previousRoot && findEntry(previousRoot, root);

    previousRoot = root;

    if (entry) {
      parentContext.focus(entry);
    }
  });

  eventBus.on('diagram.clear', () => {
    previousRoot = null;
  });

  /**
   * Find the element in the new root that contains the old one.
   */
  function findEntry(oldRoot, newRoot) {
    for (let businessObject = getBusinessObject(oldRoot); businessObject; businessObject = businessObject.$parent) {
      const element = elementRegistry.get(businessObject.id);

      if (element && element !== oldRoot && canvas.findRoot(element) === newRoot) {
        return element;
      }
    }

    return null;
  }
}

DrilldownSelection.$inject = [
  'eventBus',
  'canvas',
  'elementRegistry',
  'parentContext'
];

/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { getBusinessObject, is } from 'bpmn-js/lib/util/ModelUtil';
import { getPlaneIdFromShape } from 'bpmn-js/lib/util/DrilldownUtil';

const LOW_PRIORITY = 500;

/**
 * @typedef { {
 *   rootId: string,
 *   name: string,
 *   entryId?: string
 * } } LocalCrumb
 *
 * @typedef { LocalCrumb & {
 *   path: string,
 *   fileName: string
 * } } TrailCrumb
 */

/**
 * Knows where the user is within the diagram (the levels above the active
 * one) and how they got here from other files (the trail).
 *
 * Bridges to the app via the `drilldownNavigation` connector.
 */
export default function ParentContext(config, eventBus, canvas, elementRegistry, selection) {
  this._connector = config || null;
  this._eventBus = eventBus;
  this._canvas = canvas;
  this._elementRegistry = elementRegistry;
  this._selection = selection;

  let imported = false;

  eventBus.on('import.done', () => {
    imported = true;

    this._notifyRootChanged();
  });

  eventBus.on('root.set', LOW_PRIORITY, () => {
    imported && this._notifyRootChanged();
  });
}

ParentContext.$inject = [
  'config.drilldownNavigation',
  'eventBus',
  'canvas',
  'elementRegistry',
  'selection'
];

ParentContext.prototype.getConnector = function() {
  return this._connector;
};

/**
 * @return {TrailCrumb[]} levels in other files that led here
 */
ParentContext.prototype.getTrail = function() {
  return this._connector ? this._connector.getTrail() : [];
};

/**
 * Notify that the trail changed.
 */
ParentContext.prototype.trailChanged = function() {
  this._eventBus.fire('parentContext.changed');
};

/**
 * Get the levels from the top of the diagram to the active one.
 *
 * @param {Object} [exitElement] element that leads out of the active level
 *
 * @return { (LocalCrumb & { root: Object, businessObject: Object })[] }
 */
ParentContext.prototype.getPath = function(exitElement) {
  const canvas = this._canvas;

  const rootElement = exitElement ? canvas.findRoot(exitElement) : canvas.getRootElement();

  let chain = getBusinessObjectParentChain(rootElement);

  // collaboration: name the level after the process we leave from
  if (!chain.length && rootElement) {
    const process = findProcess(exitElement) || findProcess(rootElement.children.find(child => is(child, 'bpmn:Participant')));

    return [ {
      root: rootElement,
      businessObject: getBusinessObject(rootElement),
      rootId: rootElement.id,
      name: getName(process) || getName(getBusinessObject(rootElement)),
      entryId: exitElement && exitElement.id
    } ];
  }

  const path = chain.flatMap(businessObject => {
    const root = this._findPlane(businessObject);

    return root ? [ { root, businessObject } ] : [];
  });

  return path.map(({ root, businessObject }, index) => {
    const next = path[ index + 1 ];

    return {
      root,
      businessObject,
      rootId: root.id,
      name: businessObject.name || businessObject.id,
      entryId: next ? next.businessObject.id : exitElement && exitElement.id
    };
  });
};

/**
 * Show a level and select the element that leads down from it.
 *
 * @param {string} rootId ID of the level or of a process in it
 * @param {string} [entryId]
 *
 * @return {boolean} whether the level was found
 */
ParentContext.prototype.show = function(rootId, entryId) {
  const canvas = this._canvas,
        elementRegistry = this._elementRegistry;

  const entry = entryId && elementRegistry.get(entryId);

  const root = this._findRoot(rootId) || (entry && canvas.findRoot(entry));

  if (!root) {
    return false;
  }

  if (root !== canvas.getRootElement()) {
    canvas.setRootElement(root);
  }

  if (entry && canvas.findRoot(entry) === root) {
    this.focus(entry);
  }

  return true;
};

/**
 * Select an element and bring it into view.
 *
 * @param {Object} element
 */
ParentContext.prototype.focus = function(element) {
  this._selection.select(element);

  this._canvas.scrollToElement(element, { top: 100, bottom: 100, left: 100, right: 100 });
};

ParentContext.prototype.getLocation = function() {
  const root = this._canvas.getRootElement();

  return {
    rootId: root && root.id
  };
};

ParentContext.prototype._notifyRootChanged = function() {
  const connector = this._connector;

  connector && connector.rootChanged(this.getLocation().rootId);
};

ParentContext.prototype._findRoot = function(id) {
  const canvas = this._canvas,
        elementRegistry = this._elementRegistry;

  if (!id) {
    return null;
  }

  const root = canvas.getRootElements().find(root => root.id === id);

  if (root) {
    return root;
  }

  // a process shown as a participant
  const participant = elementRegistry.find(element => {
    const businessObject = getBusinessObject(element);

    return is(element, 'bpmn:Participant') && businessObject.get('processRef') &&
      businessObject.get('processRef').id === id;
  });

  return participant ? canvas.findRoot(participant) : null;
};

ParentContext.prototype._findPlane = function(businessObject) {
  const canvas = this._canvas;

  return (
    canvas.getRootElements().find(root => root.id === getPlaneIdFromShape(businessObject)) ||
    this._findRoot(businessObject.id)
  );
};


// helpers //////////

function getName(businessObject) {
  return businessObject && (businessObject.name || businessObject.id);
}

function findProcess(element) {
  let businessObject = element && getBusinessObject(element);

  if (is(businessObject, 'bpmn:Participant')) {
    return businessObject.get('processRef');
  }

  while (businessObject && !is(businessObject, 'bpmn:Process')) {
    businessObject = businessObject.$parent;
  }

  return businessObject;
}

function getBusinessObjectParentChain(element) {
  const parents = [];

  for (let businessObject = getBusinessObject(element); businessObject; businessObject = businessObject.$parent) {
    if (is(businessObject, 'bpmn:SubProcess') || is(businessObject, 'bpmn:Process')) {
      parents.push(businessObject);
    }
  }

  return parents.reverse();
}

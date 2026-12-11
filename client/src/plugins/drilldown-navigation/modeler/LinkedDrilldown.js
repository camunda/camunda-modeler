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

const ARROW_DOWN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M4.81801948,3.50735931 L10.4996894,9.1896894 L10.5,4 L12,4 L12,12 L4,12 L4,10.5 L9.6896894,10.4996894 L3.75735931,4.56801948 C3.46446609,4.27512627 3.46446609,3.80025253 3.75735931,3.50735931 C4.05025253,3.21446609 4.52512627,3.21446609 4.81801948,3.50735931 Z"/></svg>';

const OVERLAY_TYPE = 'linked-drilldown';

const LINKS = [
  { elementType: 'bpmn:CallActivity', extensionType: 'zeebe:CalledElement', property: 'processId', type: 'bpmn' },
  { elementType: 'bpmn:BusinessRuleTask', extensionType: 'zeebe:CalledDecision', property: 'decisionId', type: 'dmn' },
  { elementType: 'bpmn:UserTask', extensionType: 'zeebe:FormDefinition', property: 'formId', type: 'form' }
];

/**
 * @typedef { { type: 'bpmn' | 'dmn' | 'form', id: string } } Link
 */

/**
 * Offers to drill down into the process, decision or form an element links
 * to, the same way we drill down into a collapsed subprocess.
 */
export default function LinkedDrilldown(eventBus, elementRegistry, overlays, parentContext) {
  this._elementRegistry = elementRegistry;
  this._overlays = overlays;
  this._parentContext = parentContext;

  eventBus.on('import.render.complete', () => this.update());

  eventBus.on('elements.changed', ({ elements }) => {
    elements.forEach(element => this._update(element));
  });
}

LinkedDrilldown.$inject = [
  'eventBus',
  'elementRegistry',
  'overlays',
  'parentContext'
];

/**
 * Update all drilldown overlays, e.g. because linked files changed.
 */
LinkedDrilldown.prototype.update = function() {
  this._elementRegistry.forEach(element => this._update(element));
};

LinkedDrilldown.prototype._update = function(element) {
  const overlays = this._overlays,
        parentContext = this._parentContext,
        connector = parentContext.getConnector();

  overlays.remove({ element: element.id, type: OVERLAY_TYPE });

  if (!connector || element.labelTarget || !this._elementRegistry.get(element.id)) {
    return;
  }

  const link = getLink(element);

  const target = link && connector.resolveLink(link);

  if (!target) {
    return;
  }

  const button = document.createElement('button');

  button.type = 'button';
  button.className = 'bjs-drilldown dn-linked-drilldown';
  button.title = `Open ${ target.name } (${ target.fileName })`;
  button.innerHTML = ARROW_DOWN_SVG;

  button.addEventListener('click', () => {
    connector.openLink(link, parentContext.getPath(element));
  });

  overlays.add(element, OVERLAY_TYPE, {
    position: {
      bottom: -7,
      right: -8
    },
    html: button
  });
};


// helpers //////////

/**
 * @param {Object} element
 *
 * @return {Link|null}
 */
export function getLink(element) {
  const businessObject = getBusinessObject(element);

  const definition = LINKS.find(({ elementType }) => is(element, elementType));

  if (!definition) {
    return null;
  }

  const extensionElements = businessObject.get('extensionElements');

  const extension = extensionElements && extensionElements.get('values').find(
    value => is(value, definition.extensionType)
  );

  const id = extension && extension.get(definition.property);

  // expressions are only resolved at runtime
  if (!id || id.startsWith('=')) {
    return null;
  }

  return { type: definition.type, id };
}

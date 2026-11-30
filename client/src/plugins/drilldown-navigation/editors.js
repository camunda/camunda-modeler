/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { renderCrumbs } from './crumbs';

/**
 * @typedef { import('./DrilldownNavigator').Editor } Editor
 * @typedef { import('./DrilldownNavigator').default } DrilldownNavigator
 */

/**
 * @param {Object} modeler bpmn-js modeler with the drilldown navigation module
 *
 * @return {Editor}
 */
export function createBpmnEditor(modeler) {
  const parentContext = modeler.get('parentContext');

  return {
    show: (rootId, entryId) => parentContext.show(rootId, entryId),
    getLocation: () => parentContext.getLocation(),

    // the trail is read through the connector
    setTrail: () => parentContext.trailChanged(),
    renderPreview: (rootId, entryId) => modeler.get('planePreview').render(rootId, entryId),
    linksChanged: () => modeler.get('linkedDrilldown').update(),
    whenReady: () => whenImported(modeler.getDefinitions(), modeler.get('eventBus'))
  };
}

/**
 * @param {Object} modeler dmn-js modeler
 * @param {string} tabId
 * @param {DrilldownNavigator} navigator
 *
 * @return {Editor}
 */
export function createDmnEditor(modeler, tabId, navigator) {
  const trailBar = createTrailBar(modeler._container, navigator);

  const getActiveElement = () => {
    const view = modeler.getActiveView();

    return view && view.type !== 'drd' ? view.element : null;
  };

  const getLocation = () => {
    const element = getActiveElement();

    return { rootId: element ? element.id : undefined };
  };

  const update = () => {
    const view = modeler.getActiveView();

    const element = view && view.element;

    trailBar.setCurrent(element ? element.name || element.id : '');
  };

  modeler.on('views.changed', () => {
    update();

    navigator.locationChanged(tabId, getLocation());
  });

  return {
    show: rootId => {
      const view = rootId && modeler.getViews().find(
        view => view.type !== 'drd' && view.element.id === rootId
      );

      view && modeler.open(view);
    },
    getLocation,
    setTrail: trail => {
      trailBar.setTrail(trail);
      update();
    },

    // the editor opens its initial view right after import; navigate after that
    whenReady: () => whenImported(modeler.getDefinitions(), modeler).then(() => new Promise(resolve => setTimeout(resolve)))
  };
}

/**
 * @param {Object} form form editor (playground)
 * @param {string} name
 * @param {DrilldownNavigator} navigator
 *
 * @return {Editor}
 */
export function createFormEditor(form, name, navigator) {
  const trailBar = createTrailBar(form._container, navigator);

  trailBar.setCurrent(name);

  return {
    show: () => {},
    getLocation: () => ({}),
    setTrail: trail => trailBar.setTrail(trail),
    whenReady: () => Promise.resolve()
  };
}


// helpers //////////

function whenImported(definitions, events) {
  if (definitions) {
    return Promise.resolve();
  }

  return new Promise(resolve => events.once('import.done', () => resolve()));
}

/**
 * Show the trail in editors that do not have breadcrumbs of their own.
 */
function createTrailBar(container, navigator) {
  const list = document.createElement('ul');

  list.className = 'dn-breadcrumbs';

  container.classList.add('dn-breadcrumbs-host');
  container.appendChild(list);

  let trail = [];
  let current = '';

  function render() {
    container.classList.toggle('dn-breadcrumbs-shown', trail.length > 0);

    renderCrumbs(list, [
      ...trail.map((crumb, index) => ({
        name: crumb.name,
        title: `${ crumb.name } (${ crumb.fileName })`,
        external: true,
        fileStart: index === 0 || trail[ index - 1 ].path !== crumb.path,
        onClick: () => navigator.openCrumb(crumb),
        getPreview: () => navigator.getPreview(crumb)
      })),
      {
        name: current,
        current: true,
        fileStart: true
      }
    ]);
  }

  return {
    setTrail(newTrail) {
      trail = newTrail;
      render();
    },
    setCurrent(name) {
      current = name;
      render();
    }
  };
}

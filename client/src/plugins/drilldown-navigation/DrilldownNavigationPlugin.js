/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { useEffect, useState } from 'react';

import DrilldownNavigator from './DrilldownNavigator';
import DrilldownNavigationModule from './modeler';

import { createBpmnEditor, createDmnEditor, createFormEditor } from './editors';

import { active as isInputActive } from '../../util/dom/isInput';

import './DrilldownNavigation.css';

/**
 * Drill down into linked processes, decisions and forms, keep the context
 * (breadcrumbs) across files, and go back and forth (Alt + Left / Right).
 */
export default function DrilldownNavigationPlugin(props) {
  const {
    _getGlobal,
    subscribe,
    triggerAction
  } = props;

  const [ navigator ] = useState(() => new DrilldownNavigator({
    openFile: async (path) => {
      const tabs = await triggerAction('open-diagram', { path });

      return tabs && tabs[ 0 ];
    }
  }));

  useEffect(() => {
    const subscription = _getGlobal('backend').on('file-context:changed', (_, items) => {
      navigator.setItems(items);
    });

    return () => subscription.cancel();
  }, [ _getGlobal, navigator ]);

  useEffect(() => {
    const subscriptions = [
      subscribe('app.tabsChanged', ({ tabs }) => navigator.setTabs(tabs)),

      subscribe('bpmn.modeler.configure', ({ middlewares, tab }) => {
        middlewares.push(config => ({
          ...config,
          additionalModules: [
            ...(config.additionalModules || []),
            DrilldownNavigationModule
          ],
          drilldownNavigation: navigator.createConnector(tab.id)
        }));
      }),

      subscribe('bpmn.modeler.created', ({ modeler, tab }) => {
        if (modeler.get('parentContext', false)) {
          navigator.registerEditor(tab.id, createBpmnEditor(modeler));
        }
      }),

      subscribe('dmn.modeler.created', ({ modeler, tab }) => {
        navigator.registerEditor(tab.id, createDmnEditor(modeler, tab.id, navigator));
      }),

      subscribe('form.modeler.created', ({ tab, ...form }) => {
        navigator.registerEditor(tab.id, createFormEditor(form, tab.file.name, navigator));
      })
    ];

    return () => subscriptions.forEach(subscription => subscription.cancel());
  }, [ subscribe, navigator ]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isInputActive()) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigator.back();
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigator.forward();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ navigator ]);

  return null;
}

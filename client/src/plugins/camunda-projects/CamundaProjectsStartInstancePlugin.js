/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';

import classNames from 'classnames';

import { Fill } from '../../app/slot-fill';

import StartInstanceConfigValidator from '../zeebe-plugin/start-instance-plugin/StartInstanceConfigValidator';

import CamundaProjectIcon from 'icons/file-types/CamundaProject.svg';
import StartInstanceIcon from 'icons/Play.svg';

import StartInstancePluginOverlay from '../zeebe-plugin/start-instance-plugin/StartInstancePluginOverlay';

import { getSuccessNotification } from './CamundaProjectsStartInstanceNotifications';
import { CAMUNDA_PROJECT_TAB_TYPES } from './constants';

export default function CamundaProjectsStartInstancePlugin(props) {
  const {
    _getFromApp,
    _getGlobal,
    activeTab,
    displayNotification,
    emit,
    log,
    camundaProject,
    camundaProjectItems,
    subscribe,
    triggerAction,
    connectionCheckResult
  } = props;

  const [ overlayOpen, setOverlayOpen ] = useState(false);

  const deployment = _getGlobal('deployment');
  const startInstance = _getGlobal('startInstance');

  const anchorRef = useRef();

  // the overlay is anchored to the status bar button, so it closes with it
  const setAnchor = useCallback((anchor) => {
    anchorRef.current = anchor;

    if (!anchor) {
      setOverlayOpen(false);
    }
  }, []);

  const onClick = async () => {
    if (overlayOpen) {
      setOverlayOpen(false);

      return;
    }

    openOverlay();
  };

  const openOverlay = async () => {

    // TODO: save all tabs of project
    // currently this is not possible because to save a tab we need to select it first
    // see https://github.com/camunda/camunda-modeler/blob/develop/client/src/app/App.js#L1509
    const saved = await triggerAction('save-tab', { tab: activeTab });

    if (!saved) {
      return;
    }

    setOverlayOpen(true);
  };

  const canOpen = camundaProject && canDeployTab(activeTab) && canStartInstanceTab(activeTab);

  // e.g. handed over by the file start instance once the saved file turns out to be in a project
  useEffect(() => {
    if (!canOpen) {
      return;
    }

    const subscription = subscribe('app.open-start-instance', openOverlay);

    return () => subscription.cancel();
  }, [ subscribe, canOpen, activeTab ]);

  if (!camundaProject) {
    return null;
  }

  const resourceConfigs = camundaProjectItems.filter(canDeployItem).map((item) => {
    const { file, metadata } = item;

    const { path } = file;

    const { type } = metadata;

    return {
      path,
      type
    };
  });

  return <>
    { canDeployTab(activeTab) && canStartInstanceTab(activeTab) && (
      <Fill name="camunda-project-start-instance" replaces="start-instance" slot="status-bar__file" group="8_deploy" priority={ 1 }>
        <button
          onClick={ onClick }
          title="Open project start instance"
          className={ classNames('btn', { 'btn--active': overlayOpen }) }
          ref={ setAnchor }
        >
          <StartInstanceIcon className="icon" />
        </button>
      </Fill>
    ) }
    { overlayOpen && (
      <StartInstancePluginOverlay
        _getFromApp={ _getFromApp }
        activeTab={ activeTab }
        anchor={ anchorRef.current }
        connectionCheckResult={ connectionCheckResult }
        deployment={ deployment }
        emit={ emit }
        getResourceConfigs={ () => resourceConfigs }
        getSuccessNotification={ (...args) => getSuccessNotification(...args, resourceConfigs) }
        log={ log }
        onClose={ () => setOverlayOpen(false) }
        displayNotification={ displayNotification }
        renderDeploymentDescription={ `${ camundaProjectItems.length } files will be deployed` }
        renderDeploymentHeader={ <>
          <CamundaProjectIcon width="16" height="16" />Configure deployment
        </> }
        renderDeploymentSubmit="Go to start instance"
        renderStartInstanceHeader={ <><CamundaProjectIcon width="16" height="16" />Start BPMN process instance</> }
        renderStartInstanceSubmit="Start BPMN process instance"
        startInstance={ startInstance }
        startInstanceConfigValidator={ StartInstanceConfigValidator }
        triggerAction={ triggerAction }
      />
    ) }
  </>;
}

function canDeployTab(tab) {
  return tab && CAMUNDA_PROJECT_TAB_TYPES.includes(tab.type);
}

function canDeployItem(item) {
  const { metadata } = item;

  if (!metadata) {
    return false;
  }

  const { type } = metadata;

  return [
    'bpmn',
    'dmn',
    'form'
  ].includes(type);
}

function canStartInstanceTab(tab) {
  return tab && tab.type === 'cloud-bpmn';
}
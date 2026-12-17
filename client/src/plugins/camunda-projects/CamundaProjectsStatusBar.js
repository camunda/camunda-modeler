/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { useEffect, useRef, useState } from 'react';

import classnames from 'classnames';

import { omit } from 'min-dash';

import { Button } from '@camunda/design-system';

import { Fill } from '../../app/slot-fill';

import { Overlay, Section } from '../../shared/ui';
import FormFeedback from '../../shared/ui/form/FormFeedback';

import { utmTag } from '../../util/utmTag';

import { CAMUNDA_PROJECT_TAB_TYPES } from './constants';

import CamundaProjectIcon from '../../../resources/icons/file-types/CamundaProject.svg';
import ErrorIcon from '../../../resources/icons/Error.svg';

import * as css from './CamundaProjectsStatusBar.css';

const DOCUMENTATION_URL = utmTag(
  'https://docs.camunda.io/docs/components/modeler/desktop-modeler/projects/'
);

export default function CamundaProjectsStatusBar(props) {
  const ref = useRef();

  const [ isOpen, setIsOpen ] = useState(false);

  const {
    activeTab,
    onOpen,
    onRevealInFileExplorer,
    onCreateCamundaProject,
    camundaProject,
    camundaProjectColor,
    camundaProjectItems,
    camundaProjectError = null,
    tabsProvider
  } = props;

  const projectFiles = camundaProjectItems.filter(item => item.metadata?.type !== 'camundaProject');

  useEffect(() => {
    if (!camundaProject) {
      setIsOpen(false);
    }
  }, [ camundaProject ]);

  const onClickOpenPath = (path) => {
    onOpen(path);

    setIsOpen(false);
  };

  const onClickCreateCamundaProject = () => {
    onCreateCamundaProject();

    setIsOpen(false);
  };

  return <>
    {
      isCamundaProjectAllowed(activeTab) && <Fill slot="status-bar__file" group="0_camunda-project">
        <button
          className={ classnames('btn', {
            'btn--active': isOpen,
            'btn--primary has-camunda-project': !!camundaProject,
            [ css.CamundaProjectsButton ]: !!camundaProject && !!camundaProjectColor
          }) }
          style={ camundaProject && camundaProjectColor ? { '--camunda-project-color': camundaProjectColor } : undefined }
          ref={ ref }
          onClick={ () => setIsOpen(!isOpen) }
          title={ camundaProject ? 'This file is part of a project' : 'New project...' }
        >
          <CamundaProjectIcon width="16" height="16" />
        </button>
      </Fill>
    }
    {
      isOpen && <Overlay className={ classnames(css.CamundaProjectsOverlay, {
        'camunda-project': camundaProject,
        'no-camunda-project': !camundaProject
      }) } id="camunda-project-overlay" anchor={ ref.current } maxHeight="calc(100vh - 40px)" onClose={ () => setIsOpen(false) }>
        {
          !camundaProject
            ? <>
              <Section className="camunda-project-section">
                <Section.Body>
                  <p>Create a <a href={ DOCUMENTATION_URL }>project</a>:</p>
                  <ul>
                    <li>Deploy and test resources (BPMN, DMN, forms) as a single unit</li>
                    <li>Benefit from cross-file editor intelligence and improved discovery</li>
                  </ul>
                  <Button type="button" className="create-camunda-project-btn" onClick={ onClickCreateCamundaProject }>
                    Create a new project
                  </Button>
                </Section.Body>
              </Section>
            </>
            : <>
              <Section>
                <div className="camunda-project-header">
                  <Section.Header>Project</Section.Header>
                  <a href={ DOCUMENTATION_URL }>Learn more</a>
                </div>
                <Section.Body>
                  <ul className="files camunda-project-file" role="menu">
                    <li role="menuitem" className="file" key={ camundaProject.file.path } title={ camundaProject.file.path }>
                      <button type="button" onClick={ () => onRevealInFileExplorer(camundaProject.file.path) }>
                        <CamundaProjectIcon className="file-icon" width="16" height="16" /><span className="file-name">{ camundaProject.file.name }</span>
                      </button>
                    </li>
                  </ul>
                </Section.Body>
              </Section>
              {
                camundaProjectError && <Section>
                  <Section.Body className="camunda-project-error">
                    <FormFeedback error={ camundaProjectError } />
                  </Section.Body>
                </Section>
              }
              {
                projectFiles.length > 0 && <Section>
                  <Section.Header>
                    Files
                  </Section.Header>
                  <Section.Body>
                    <ul className="files camunda-project-files" role="menu">
                      {
                        sortByType(projectFiles).map(item => {
                          const { file } = item;

                          const error = hasErrorMessage(item);

                          // not indexed, e.g. a Markdown prompt: the Modeler can not
                          // open it, reveal it in the file explorer like the project file
                          const isIndexed = !!item.metadata;

                          let Icon;

                          if (error) {
                            Icon = ErrorIcon;
                          } else if (isIndexed) {
                            const provider = tabsProvider.getProviderForFile(file);

                            Icon = provider?.getIcon(file);
                          }

                          const isActiveTab = activeTab && activeTab.file.path === file.path;

                          const title = error ? `${ file.path} (${ getErrorMessages(item) })` : file.path;

                          return <li role="menuitem" className={
                            classnames('file', {
                              'file-active': isActiveTab,
                              'file-error': error
                            })
                          } key={ file.path } title={ title }>
                            <button
                              type="button"
                              onClick={ () => isIndexed ? onClickOpenPath(file.path) : onRevealInFileExplorer(file.path) }
                              disabled={ isActiveTab || error }
                            >
                              {Icon ? <Icon className="file-icon" width="16" height="16" /> : <span className="file-icon file-icon--none" />}
                              <span className="file-name">{ file.name }</span>
                            </button>
                          </li>;
                        })
                      }
                    </ul>
                  </Section.Body>
                </Section>
              }
            </>
        }
      </Overlay>
    }
  </>;
}

function sortByType(items) {
  const groupedByType = items.reduce((acc, item) => {
    const { metadata } = item;

    let type;

    if (hasErrorMessage(item)) {
      type = 'error';
    } else {
      type = metadata?.type;
    }

    if (!acc[type]) {
      acc[type] = [];
    }

    acc[type].push(item);

    return acc;
  }, {});

  for (const type in groupedByType) {
    groupedByType[type].sort((a, b) => a.file.name.localeCompare(b.file.name));
  }

  return Object.values(omit(groupedByType, 'error')).flat().concat(groupedByType.error || []);
}

function hasErrorMessage(item) {
  return item.file.messages?.some(({ error }) => error);
}

function getErrorMessages(item) {
  return item.file.messages?.filter(({ error }) => error).map(({ message }) => message).join(', ');
}

function isCamundaProjectAllowed(tab) {
  if (!tab) {
    return false;
  }

  return CAMUNDA_PROJECT_TAB_TYPES.includes(tab.type);
}
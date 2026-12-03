/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { useEffect, useState } from 'react';

import BPMNIcon from '../../../resources/icons/file-types/BPMN.svg';
import DMNIcon from '../../../resources/icons/file-types/DMN.svg';
import FormIcon from '../../../resources/icons/file-types/Form.svg';

import * as css from './ResourceBreadcrumbs.css';

/**
 * @typedef { import('./ResourceTrails').Crumb } Crumb
 */

const FILE_ICONS = {
  bpmn: BPMNIcon,
  dmn: DMNIcon,
  form: FormIcon
};

/**
 * Number of crumbs shown at most before the middle ones collapse.
 */
const MAX_CRUMBS = 2;

/**
 * Breadcrumbs leading back to the diagrams a file was reached from.
 *
 * Each crumb is a file and the element in it that links to the next file.
 *
 * @param { {
 *   trail: Crumb[],
 *   current: string,
 *   onOpen: (crumb: Crumb) => void,
 *   onOpenElement: (crumb: Crumb) => void
 * } } props
 */
export default function ResourceBreadcrumbs(props) {
  const {
    trail,
    current,
    onOpen,
    onOpenElement
  } = props;

  const [ expanded, setExpanded ] = useState(false);

  useEffect(() => setExpanded(false), [ trail ]);

  if (!trail.length) {
    return null;
  }

  const collapsed = !expanded && trail.length > MAX_CRUMBS;

  const crumbs = collapsed ? [ trail[0], trail[trail.length - 1] ] : trail;

  return (
    <nav className={ css.ResourceBreadcrumbs } aria-label="Linked from">
      <ol>
        {
          crumbs.map((crumb, index) => (
            <React.Fragment key={ crumb.path }>
              {
                collapsed && index === 1 && (
                  <li>
                    <button
                      type="button"
                      className="crumb-more"
                      title="Show full path"
                      aria-label="Show full path"
                      onClick={ () => setExpanded(true) }
                    >…</button>
                  </li>
                )
              }
              <li>
                <button
                  type="button"
                  className="crumb-file"
                  title={ crumb.path }
                  onClick={ () => onOpen(crumb) }
                >
                  <FileIcon name={ crumb.name } />
                  <span className="crumb-label">{ getBaseName(crumb.name) }</span>
                </button>
                <span className="crumb-in" aria-hidden="true">/</span>
                <button
                  type="button"
                  className="crumb-element"
                  title={ `Open ${ crumb.elementName } in ${ crumb.name }` }
                  onClick={ () => onOpenElement(crumb) }
                >
                  <span className="crumb-label">{ crumb.elementName }</span>
                </button>
              </li>
            </React.Fragment>
          ))
        }
        <li className="crumb-current" aria-current="page" title={ current }>
          <FileIcon name={ current } />
          <span className="crumb-label">{ getBaseName(current) }</span>
        </li>
      </ol>
    </nav>
  );
}

function FileIcon({ name }) {
  const Icon = FILE_ICONS[ getExtension(name) ];

  return Icon ? <Icon className="crumb-icon" aria-hidden="true" /> : null;
}

function getExtension(name) {
  return name.split('.').pop().toLowerCase();
}

function getBaseName(name) {
  return FILE_ICONS[ getExtension(name) ] ? name.replace(/\.[^.]+$/, '') : name;
}

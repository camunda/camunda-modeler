/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React, { Fragment } from 'react';

import * as css from './ResourceBreadcrumbs.css';

/**
 * @typedef { import('./ResourceTrails').Crumb } Crumb
 */

/**
 * Breadcrumbs leading back to the diagrams a file was reached from.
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

  if (!trail.length) {
    return null;
  }

  return (
    <nav className={ css.ResourceBreadcrumbs } aria-label="Linked from">
      <ol>
        {
          trail.map((crumb, index) => (
            <Fragment key={ index }>
              <li>
                <button type="button" title={ crumb.path } onClick={ () => onOpen(crumb) }>
                  { crumb.name }
                </button>
              </li>
              <li>
                <button type="button" title={ `Open ${ crumb.elementName } in ${ crumb.name }` } onClick={ () => onOpenElement(crumb) }>
                  { crumb.elementName }
                </button>
              </li>
            </Fragment>
          ))
        }
        <li aria-current="page">{ current }</li>
      </ol>
    </nav>
  );
}

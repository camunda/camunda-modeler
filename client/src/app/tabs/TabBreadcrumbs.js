/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import React from 'react';

import classNames from 'classnames';

import { Slot } from '../slot-fill';

import * as css from './TabBreadcrumbs.css';

/**
 * Slot for breadcrumbs shown on top of the editor canvas.
 *
 * Rendered absolutely positioned unless `inline` is set.
 *
 * @param { { className?: string, inline?: boolean } } props
 */
export default function TabBreadcrumbs(props) {
  const {
    className,
    inline = false
  } = props;

  return (
    <div className={ classNames(css.TabBreadcrumbs, 'tab-breadcrumbs', { 'tab-breadcrumbs--inline': inline }, className) }>
      <Slot name="tab-breadcrumbs" />
    </div>
  );
}

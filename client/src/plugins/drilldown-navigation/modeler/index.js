/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import ContextBreadcrumbs from './ContextBreadcrumbs';
import DrilldownSelection from './DrilldownSelection';
import LinkedDrilldown from './LinkedDrilldown';
import ParentContext from './ParentContext';
import PlanePreview from './PlanePreview';

export default {
  __init__: [ 'drilldownSelection', 'linkedDrilldown' ],

  // replaces the bpmn-js breadcrumbs
  drilldownBreadcrumbs: [ 'type', ContextBreadcrumbs ],
  drilldownSelection: [ 'type', DrilldownSelection ],
  linkedDrilldown: [ 'type', LinkedDrilldown ],
  parentContext: [ 'type', ParentContext ],
  planePreview: [ 'type', PlanePreview ]
};

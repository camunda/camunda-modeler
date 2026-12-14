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

import classnames from 'classnames';

import { isNil } from 'min-dash';

import { Link, StatusIcon } from '@camunda/design-system';

import { ExternalLink } from '@camunda/design-system/icons';

import { Fill } from '../../../slot-fill';

import LintingStatusBarItem from './LintingStatusBarItem';

import * as css from './LintingTab.css';

const SEVERITY_ORDER = {
  error: 0,
  warning: 1,
  info: 2
};

const STATUS_ICON_VARIANTS = {
  error: 'danger',
  warning: 'warning',
  info: 'info'
};

export default function LintingTab(props) {
  const {
    layout = {},
    diagnostics: reports,
    onAction
  } = props;

  const onClick = (report) => () => {
    if (!window.getSelection().toString().length) {
      onAction('showLintError', report);
    }
  };

  const onToggle = () => {
    const { panel = {} } = layout;

    if (!panel.open || panel.tab !== 'linting') {
      onAction('open-panel', { tab: 'linting' });
    } else if (panel.tab === 'linting') {
      onAction('close-panel');
    }
  };

  return <>
    <Fill slot="bottom-panel"
      id="linting"
      label="Problems"
      layout={ layout }
      priority={ 10 }>
      { reports.length
        ? null
        : (
          <div className={ classnames(css.LintingTabItem, 'linting-tab-item--empty') }>
            <div className="linting-tab-item__header">
              <StatusIcon variant="success" />
              <span className="linting-tab-item__label">No problems found.</span>
            </div>
          </div>
        )
      }
      {
        sortReports(reports).map(((report, index) => {
          return <LintingTabItem
            key={ index }
            report={ report }
            onClick={ onClick(report) }
            onAction={ onAction }
          />;
        }))
      }
    </Fill>
    <LintingStatusBarItem
      layout={ layout }
      diagnostics={ reports }
      onToggle={ onToggle } />
  </>;
}

function LintingTabItem(props) {
  const {
    report,
    onClick,
    onAction
  } = props;

  const {
    documentation,
    message,
    severity
  } = report;

  const documentationUrl = documentation?.url;
  const reportName = getReportName(report);

  return <div
    onClick={ onClick }
    className={ classnames(css.LintingTabItem, 'linting-tab-item', {
      'linting-tab-item--error': severity === 'error',
      'linting-tab-item--warning': severity === 'warning',
      'linting-tab-item--info': severity === 'info'
    }) }>
    <button className="linting-tab-item__header" onClick={ onClick }>
      { STATUS_ICON_VARIANTS[ severity ] && <StatusIcon variant={ STATUS_ICON_VARIANTS[ severity ] } /> }
      <span className="linting-tab-item__label">{ reportName }</span>
    </button>
    <div className="linting-tab-item__content">
      { report.source === 'lint-rule-errors'
        ? `Rule <${ report.rule }> errored with the following message: ${ message }`
        : message }
      {
        !isNil(documentationUrl) && (
          <Link
            className="linting-tab-item__link"
            href={ documentationUrl }
            target="_blank"
            rel="noopener noreferrer"
            onClick={ stopPropagation }
            aria-label="Go to documentation"
          >
            <ExternalLink aria-hidden="true" />
          </Link>
        )
      }
      {
        report.action && (
          <Link asChild>
            <button
              type="button"
              onClick={ (event) => {
                event.preventDefault();
                stopPropagation(event);
                onAction(report.action.handler, report.action.options);
              } }
            >
              { report.action.label }
            </button>
          </Link>
        )
      }
    </div>
  </div>;
}

function getReportName(report) {
  if (report.source === 'lint-rule-errors') {
    return 'Rule error';
  }

  const {
    id,
    name,
    rule
  } = report;

  // diagram-level reports, e.g. a rule that failed to run, have no element
  return name || id || rule || '';
}

/**
 * Sort reports by:
 *
 * 1. severity
 *   1.1 error
 *   1.2 warning
 *   1.3 info
 * 2. name or ID
 *
 * @param {Object[]} reports
 *
 * @returns {Object[]}
 */
function sortReports(reports) {
  return [ ...reports ].sort((a, b) => {
    const severityOrder = SEVERITY_ORDER[ a.severity ] - SEVERITY_ORDER[ b.severity ];

    return severityOrder || getReportName(a).toLowerCase().localeCompare(getReportName(b).toLowerCase());
  });
}

function stopPropagation(event) {
  event.stopPropagation();
}

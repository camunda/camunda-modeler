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

import semver from 'semver';

import {
  Button,
  Link,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@camunda/design-system';

import {
  JSONInput,
  Section,
  TextInput
} from '../../../shared/ui';

import {
  Field,
  Form,
  Formik
} from 'formik';

import { getMessageForReason } from '../shared/util';

import FormFeedback from '../../../shared/ui/form/FormFeedback';

import { utmTag } from '../../../util/utmTag';

import * as css from './StartInstanceConfigForm.css';

const MIN_VERSION_SUPPORTING_BUSINESS_ID = '8.9.0';

export default function StartInstanceConfigForm(props) {
  const {
    getFieldError: _getFieldError,
    initialFieldValues,
    onSubmit,
    renderDescription = null,
    renderHeader = null,
    renderSubmit = 'Submit',
    validateForm,
    validateField,
    VariablesComponent = JSONInput,
    variablesComponentProps = {},
    connectionCheckResult,
    error = null,
    hasLintErrors = false,
    handleChangeConnections,
    handleManageConnections,
    handleOpenLintingPanel
  } = props;

  const businessIdUnsupported = isBusinessIdUnsupportedInConnectedCluster(connectionCheckResult);

  const getFieldError = (meta, fieldName) => {
    return _getFieldError(fieldName) || (meta.touched && meta.error);
  };

  return (
    <Formik
      initialValues={ initialFieldValues }
      onSubmit={ onSubmit }
      validate={ validateForm }
      validateOnBlur
      validateOnMount
    >
      {
        props => {
          return (
            <Form>
              <Section>
                {
                  renderHeader && (
                    <Section.Header className="form-header">
                      { renderHeader }
                    </Section.Header>
                  )
                }
                {
                  renderDescription && (
                    <Section.Body className="form-description">
                      { renderDescription }
                    </Section.Body>
                  )
                }
                <Section.Body className="form-body">
                  <fieldset className="fieldset">
                    <div className="fields">
                      <Field
                        name="variables"
                        validate={ value => validateField('variables', value) }
                      >
                        {({ field, form }) => (
                          <VariablesComponent
                            field={ field }
                            form={ form }
                            label={
                              <>
                                <TermTooltip
                                  term="Variables"
                                  definition={
                                    <>
                                      JSON data passed into the process instance at startup. Variables can drive routing decisions, feed
                                      service tasks, and be read or updated throughout the process.{ ' ' }
                                      <Link
                                        inline
                                        href={ utmTag('https://docs.camunda.io/docs/components/concepts/variables') }
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        Learn more.
                                      </Link>
                                    </>
                                  }
                                />
                                { ' ' }(optional)
                              </>
                            }
                            description={ <span>Must be a proper <a href="https://www.w3schools.com/js/js_json_intro.asp">JSON string</a> representing <a href={ utmTag('https://docs.camunda.io/docs/components/concepts/variables/') }>Zeebe variables</a>.</span> }
                            hint="A JSON string representing the variables the process instance is started with."
                            fieldError={ getFieldError }
                            { ...variablesComponentProps }
                          />
                        )}
                      </Field>
                      <Field
                        name="businessId"
                        validate={ value => validateField('businessId', value) }
                      >
                        {({ field, form }) => {
                          return (
                            <TextInput
                              field={ field }
                              form={ form }
                              label={
                                <>
                                  <TermTooltip
                                    term="Business ID"
                                    definition={
                                      <>
                                        Assign an ID from your own systems (e.g., an order or case number) to this instance for easier lookup,
                                        tracing, and duplicate prevention.{ ' ' }
                                        <Link
                                          inline
                                          href={ utmTag('https://docs.camunda.io/docs/components/concepts/process-instance-creation/#business-id') }
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          Learn more.
                                        </Link>
                                      </>
                                    }
                                  />
                                  { ' ' }(optional)
                                </>
                              }
                              description={ businessIdUnsupported && field.value
                                ? <span className="version-hint">Requires Camunda { MIN_VERSION_SUPPORTING_BUSINESS_ID } or later</span>
                                : null
                              }
                              hint="A unique identifier for the process instance."
                              fieldError={ getFieldError }
                            />
                          );
                        }}
                      </Field>
                    </div>
                  </fieldset>
                  <Section.Actions>
                    <Button
                      type="submit"
                      disabled={ props.isSubmitting || !!error }>
                      { renderSubmit }
                    </Button>
                    { error && <FormFeedback error={ error } /> }
                    { !error && connectionCheckResult?.success === false && (
                      <FormFeedback
                        error={ <>
                          Could not establish connection: <br />
                          { getMessageForReason(connectionCheckResult?.reason) } <br />
                          <a href="#" onClick={ handleChangeConnections }>Change</a> or <a href="#" onClick={ handleManageConnections }>manage connections.</a>
                        </> }
                      />
                    )}
                    { !error && connectionCheckResult?.success !== false && hasLintErrors && (
                      <FormFeedback
                        error={ <>
                          Diagram has errors. <a href="#" onClick={ handleOpenLintingPanel }>Show errors.</a>
                        </> }
                      />
                    )}
                  </Section.Actions>
                </Section.Body>
              </Section>
            </Form>
          );
        }
      }
    </Formik>
  );
}

function isBusinessIdUnsupportedInConnectedCluster(connectionCheckResult) {
  if (!connectionCheckResult?.success) {
    return false;
  }

  const gatewayVersion = connectionCheckResult?.response?.gatewayVersion;

  if (!gatewayVersion) {
    return false;
  }

  const coercedVersion = semver.coerce(gatewayVersion);

  return semver.compare(coercedVersion || '0', MIN_VERSION_SUPPORTING_BUSINESS_ID) < 0;
}

/**
 * Defined term whose definition may hold a link: the tooltip stays open while
 * the pointer moves onto it, unlike the design system `DefinitionTooltip`.
 */
function TermTooltip({ term, definition }) {
  return (
    <Tooltip delayDuration={ 250 }>
      <TooltipTrigger asChild>
        <span className={ css.DefinitionTerm } tabIndex={ 0 }>{ term }</span>
      </TooltipTrigger>
      <TooltipContent side="left" className={ css.DefinitionTooltip }>
        { definition }
      </TooltipContent>
    </Tooltip>
  );
}

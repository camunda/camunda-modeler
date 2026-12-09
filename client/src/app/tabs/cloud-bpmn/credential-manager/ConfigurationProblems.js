/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';

const CREDENTIAL_REFERENCE_PREFIX = '=camunda.vars.env.';

const RULE = 'camunda/configuration';

/**
 * Report the bound Configuration properties the configuration chooser warns
 * about (not found, incompatible or failed to load), as lint results for the
 * problems panel.
 *
 * @param {Object[]} elements
 * @param {Object|null} elementTemplates
 * @param {Object} configurationInstances
 *
 * @returns {Object[]} lint results
 */
export function getConfigurationProblems(elements, elementTemplates, configurationInstances) {
  if (!elementTemplates) {
    return [];
  }

  return elements.flatMap(element => {

    // labels and subprocess planes share the business object of the element
    // they belong to
    if (element.id !== getBusinessObject(element).id) {
      return [];
    }

    const elementTemplate = elementTemplates.get(element);

    const properties = elementTemplate && elementTemplate.properties || [];

    return properties
      .filter(property => property.type === 'Configuration'
        && elementTemplates.isConditionMet(element, properties, property))
      .flatMap(property => {
        const message = getProblemMessage(
          elementTemplates.getPropertyValue(element, property),
          property,
          configurationInstances
        );

        return message ? [ {
          id: element.id,
          name: getBusinessObject(element).get('name'),
          category: 'warn',
          message,
          rule: RULE
        } ] : [];
      });
  });
}


// helpers //////////

/**
 * Mirror the warning the configuration chooser shows for a bound value, if any.
 *
 * @param {string} [value]
 * @param {Object} property
 * @param {Object} configurationInstances
 *
 * @returns {string|null}
 */
function getProblemMessage(value, property, configurationInstances) {
  if (!value) {
    return null;
  }

  const {
    configurationTemplate,
    configurationTemplateVersion
  } = property;

  const name = value.startsWith(CREDENTIAL_REFERENCE_PREFIX)
    ? value.slice(CREDENTIAL_REFERENCE_PREFIX.length)
    : value;

  if (configurationInstances.hasError()) {
    return `Configuration <${ name }> could not be loaded from cluster`;
  }

  const selected = configurationInstances
    .getSelectableByConfigurationTemplate(configurationTemplate, configurationTemplateVersion)
    .some(instance => CREDENTIAL_REFERENCE_PREFIX + instance.name === value);

  if (selected || configurationInstances.isLoading() || !configurationInstances.isAvailable()) {
    return null;
  }

  const boundInstance = configurationInstances.getReferencedInstanceByName(name);

  if (boundInstance) {
    const {
      configurationTemplate: instanceTemplate,
      configurationTemplateVersion: instanceVersion
    } = boundInstance.metadata || {};

    if (instanceTemplate !== configurationTemplate) {
      return `Configuration <${ name }> has an incompatible type`;
    }

    // the declared version is treated as the minimum required version
    if (configurationTemplateVersion != null && (instanceVersion == null || instanceVersion < configurationTemplateVersion)) {
      return `Configuration <${ name }> has version ${ instanceVersion == null ? '?' : instanceVersion }, ` +
        `requires version ${ configurationTemplateVersion }+`;
    }
  }

  // bound, but not selectable
  return `Configuration <${ name }> not found on cluster`;
}

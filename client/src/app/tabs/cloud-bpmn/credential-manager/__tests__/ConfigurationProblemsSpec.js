/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

import { expect } from 'chai';

import { BpmnModdle } from 'bpmn-moddle';

import ZeebeBpmnModdle from 'zeebe-bpmn-moddle/resources/zeebe.json';

import EventBus from 'diagram-js/lib/core/EventBus';

import { CloudElementTemplatesCoreModule } from 'bpmn-js-element-templates';

import { getConfigurationProblems } from '../ConfigurationProblems';

const [ , ConfigurationInstances ] = CloudElementTemplatesCoreModule.configurationInstances;
const [ , ElementTemplates ] = CloudElementTemplatesCoreModule.elementTemplates;

const CONFIGURATION_TEMPLATE = 'io.camunda:auth';

const CONFIGURATION_PROPERTY = {
  id: 'authentication',
  type: 'Configuration',
  label: 'Authentication',
  configurationTemplate: CONFIGURATION_TEMPLATE,
  configurationTemplateVersion: 2,
  condition: { property: 'authType', equals: 'credential' }
};

const TEMPLATE = {
  $schema: 'https://unpkg.com/@camunda/zeebe-element-templates-json-schema/resources/schema.json',
  id: 'io.camunda:rest',
  name: 'REST',
  version: 1,
  appliesTo: [ 'bpmn:ServiceTask' ],
  properties: [
    {
      id: 'authType',
      type: 'Hidden',
      binding: { type: 'zeebe:input', name: 'authType' }
    },
    {
      ...CONFIGURATION_PROPERTY,
      binding: { type: 'zeebe:input', name: 'authentication' }
    }
  ]
};

const PROPERTY_TEMPLATE = {
  ...TEMPLATE,
  id: 'io.camunda:rest-property',
  properties: [
    TEMPLATE.properties[0],
    {
      ...CONFIGURATION_PROPERTY,
      binding: { type: 'zeebe:property', name: 'authentication' }
    }
  ]
};

const COMPATIBLE_METADATA = {
  kind: 'CREDENTIAL',
  configurationTemplate: CONFIGURATION_TEMPLATE,
  configurationTemplateVersion: 2
};


describe('getConfigurationProblems', function() {

  it('should report a configuration not found on cluster', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH' });
    const configurationInstances = createConfigurationInstances({
      selectableInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.eql([ {
      id: 'Task_1',
      name: 'REST call',
      category: 'warn',
      message: 'Configuration <GIBBERISH> not found on cluster',
      rule: 'camunda/configuration'
    } ]);
  });


  it('should report a configuration that is not a reference', function() {

    // given
    const element = createElement({ input: 'GIBBERISH' });
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <GIBBERISH> not found on cluster' ]);
  });


  it('should report a malformed value matching a referenced configuration', function() {

    // given
    const element = createElement({ input: 'CRED_A' });
    const configurationInstances = createConfigurationInstances({
      selectableInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ],
      referencedInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> not found on cluster' ]);
  });


  it('should report a compatible configuration that is not selectable', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      referencedInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> not found on cluster' ]);
  });


  it('should report a configuration without kind', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const metadata = { ...COMPATIBLE_METADATA, kind: undefined };
    const configurationInstances = createConfigurationInstances({
      selectableInstances: [ { name: 'CRED_A', metadata } ],
      referencedInstances: [ { name: 'CRED_A', metadata } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> not found on cluster' ]);
  });


  it('should report a configuration bound to a zeebe:property', function() {

    // given
    const element = createElement({
      property: '=camunda.vars.env.GIBBERISH',
      template: PROPERTY_TEMPLATE
    });
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getProblems(element, configurationInstances, PROPERTY_TEMPLATE);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <GIBBERISH> not found on cluster' ]);
  });


  it('should report a configuration of incompatible type', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      referencedInstances: [ {
        name: 'CRED_A',
        metadata: { ...COMPATIBLE_METADATA, configurationTemplate: 'io.camunda:other' }
      } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> has an incompatible type' ]);
  });


  it('should report a configuration of outdated version', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      referencedInstances: [ {
        name: 'CRED_A',
        metadata: { ...COMPATIBLE_METADATA, configurationTemplateVersion: 1 }
      } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> has version 1, requires version 2+' ]);
  });


  it('should report a configuration without version', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      referencedInstances: [ {
        name: 'CRED_A',
        metadata: { ...COMPATIBLE_METADATA, configurationTemplateVersion: undefined }
      } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> has version ?, requires version 2+' ]);
  });


  it('should report configurations that could not be loaded', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      selectableInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ]
    });

    configurationInstances.setState({ loading: false, error: true });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(messages(problems)).to.eql([ 'Configuration <CRED_A> could not be loaded from cluster' ]);
  });


  it('should not report a compatible configuration', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.CRED_A' });
    const configurationInstances = createConfigurationInstances({
      selectableInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ],
      referencedInstances: [ { name: 'CRED_A', metadata: COMPATIBLE_METADATA } ]
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.be.empty;
  });


  it('should not report an unbound configuration', function() {

    // given
    const element = createElement({});
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.be.empty;
  });


  it('should not report an inactive configuration', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH', authType: 'none' });
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.be.empty;
  });


  it('should not report while loading', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH' });
    const configurationInstances = createConfigurationInstances();

    configurationInstances.setState({ loading: true });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.be.empty;
  });


  it('should not report without a connected cluster', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH' });
    const configurationInstances = createConfigurationInstances();

    configurationInstances.setState({
      available: false,
      loading: false,
      unavailableMessage: 'Connect to Camunda to manage credentials.'
    });

    // when
    const problems = getProblems(element, configurationInstances);

    // then
    expect(problems).to.be.empty;
  });


  it('should not report labels', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH' });
    const label = { id: 'Task_1_label', businessObject: element.businessObject, labelTarget: element };
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getConfigurationProblems(
      [ element, label ],
      createElementTemplates(TEMPLATE),
      configurationInstances
    );

    // then
    expect(problems).to.have.length(1);
  });


  it('should not report subprocess planes', function() {

    // given
    const element = createElement({ input: '=camunda.vars.env.GIBBERISH' });
    const plane = { id: 'Task_1_plane', type: 'bpmn:ServiceTask', businessObject: element.businessObject };
    const configurationInstances = createConfigurationInstances();

    // when
    const problems = getConfigurationProblems(
      [ element, plane ],
      createElementTemplates(TEMPLATE),
      configurationInstances
    );

    // then
    expect(problems).to.have.length(1);
    expect(problems[0].id).to.eql('Task_1');
  });

});


// helpers //////////

function getProblems(element, configurationInstances, template = TEMPLATE) {
  return getConfigurationProblems([ element ], createElementTemplates(template), configurationInstances);
}

function messages(problems) {
  return problems.map(problem => problem.message);
}

function createElementTemplates(template) {
  const elementTemplates = new ElementTemplates(null, null, new EventBus(), null, null, null, {});

  elementTemplates.set([ template ]);

  return elementTemplates;
}

function createConfigurationInstances(state = {}) {
  const configurationInstances = new ConfigurationInstances(new EventBus());

  configurationInstances.setState({
    available: true,
    loading: false,
    error: false,
    selectableInstances: [],
    referencedInstances: [],
    ...state
  });

  return configurationInstances;
}

/**
 * Create a templated service task holding the given configuration reference
 * as a `zeebe:input` source or a `zeebe:property` value.
 */
function createElement({ input, property, authType = 'credential', template = TEMPLATE }) {
  const moddle = new BpmnModdle({ zeebe: ZeebeBpmnModdle });

  const inputParameters = [
    moddle.create('zeebe:Input', { source: authType, target: 'authType' })
  ];

  if (input) {
    inputParameters.push(moddle.create('zeebe:Input', { source: input, target: 'authentication' }));
  }

  const values = [ moddle.create('zeebe:IoMapping', { inputParameters }) ];

  if (property) {
    values.push(moddle.create('zeebe:Properties', {
      properties: [
        moddle.create('zeebe:Property', { name: 'authentication', value: property })
      ]
    }));
  }

  const businessObject = moddle.create('bpmn:ServiceTask', {
    id: 'Task_1',
    name: 'REST call',
    'zeebe:modelerTemplate': template.id,
    'zeebe:modelerTemplateVersion': template.version,
    extensionElements: moddle.create('bpmn:ExtensionElements', { values })
  });

  return { id: 'Task_1', type: 'bpmn:ServiceTask', businessObject };
}

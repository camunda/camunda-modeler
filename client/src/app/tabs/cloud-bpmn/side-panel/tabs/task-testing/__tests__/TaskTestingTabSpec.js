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
import * as sinon from 'sinon';
import React from 'react';

import { ZeebeVariableResolverModule } from '@bpmn-io/variable-resolver';

import Modeler from 'bpmn-js-headless/lib/Modeler';

import { render, waitFor, screen } from '@testing-library/react';

import TaskTestingTab, {
  CANNOT_CONNECT_TITLE,
  DEFAULT_CONFIGURE_DESCRIPTION,
  LINTING_ERRORS_DESCRIPTION,
  LINTING_ERRORS_TITLE,
  SHOW_PROBLEMS_LABEL,
  UNSUPPORTED_EXECUTION_PLATFORM_VERSION_TITLE,
  UNSUPPORTED_PROTOCOL_TITLE
} from '../TaskTestingTab';

import { Config, Deployment, StartInstance, ZeebeAPI } from '../../../../../../__tests__/mocks';

import { EventsContext } from '../../../../../../EventsContext';

import diagramXML from './TaskTestingTab.bpmn';


describe('<TaskTestingTab>', function() {

  let modeler;

  beforeEach(async function() {
    modeler = new Modeler({
      additionalModules: [
        ZeebeVariableResolverModule
      ]
    });

    await modeler.importXML(diagramXML);
  });

  it('should render empty', async function() {

    // given
    renderTab(modeler);

    // then
    expect(screen.getByText('Select a task, subprocess, or call activity to validate it.')).to.exist;
  });


  it('should be ready despite rule failures and non-blocking diagnostics', async function() {

    // given
    renderTab(modeler, {
      diagnostics: [
        { source: 'lint-rule-errors', severity: 'warning', rule: 'broken-rule', message: 'Failed' },
        { source: 'other', severity: 'error', message: 'Other error' },
        { source: 'lint', severity: 'warning', message: 'Lint warning' }
      ]
    });

    // when
    await selectElement(modeler, 'Task_1');

    // then
    await waitFor(() => expect(screen.getByRole('button', { name: 'Execute' }).disabled).to.be.false);
    expect(screen.queryByText(LINTING_ERRORS_TITLE)).not.to.exist;
  });


  it('should label the configure button without connection or linting errors', async function() {

    // given
    renderTab(modeler);

    // when
    await selectElement(modeler, 'Task_1');

    // then
    expect(await screen.findByRole('button', { name: DEFAULT_CONFIGURE_DESCRIPTION })).to.exist;
  });


  describe('errors', function() {

    it('should show error (execution platform version not supported)', async function() {

      // given
      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.7.0'
          }
        }
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(UNSUPPORTED_EXECUTION_PLATFORM_VERSION_TITLE)).to.exist;
      });
    });


    it('should open connection selector on click (execution platform version not supported)', async function() {

      // given
      const onAction = sinon.spy();

      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.7.0'
          }
        },
        onAction
      });

      await selectElement(modeler, 'Task_1');

      // when
      const button = await screen.findByTestId('configure-btn');

      button.click();

      // then
      await waitFor(() => {
        expect(onAction).to.have.been.calledWith('open-connection-selector');
      });
    });


    it('should show error (gRPC connection not supported)', async function() {

      // given
      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'grpc',
            gatewayVersion: '8.8.0'
          }
        }
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(UNSUPPORTED_PROTOCOL_TITLE)).to.exist;
      });
    });


    it('should open connection selector on click (gRPC connection not supported)', async function() {

      // given
      const onAction = sinon.spy();

      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'grpc',
            gatewayVersion: '8.8.0'
          }
        },
        onAction
      });

      await selectElement(modeler, 'Task_1');

      // when
      const button = await screen.findByTestId('configure-btn');

      button.click();

      // then
      await waitFor(() => {
        expect(onAction).to.have.been.calledWith('open-connection-selector');
      });
    });


    it('should show error (cannot connect to cluster)', async function() {

      // given
      renderTab(modeler, {
        connectionCheckResult: {
          success: false,
          reason: 'Foo'
        }
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(CANNOT_CONNECT_TITLE)).to.exist;
      });
    });


    it('should open connection selector on click (cannot connect to cluster)', async function() {

      // given
      const onAction = sinon.spy();

      renderTab(modeler, {
        connectionCheckResult: {
          success: false,
          reason: 'Foo'
        },
        onAction
      });

      await selectElement(modeler, 'Task_1');

      // when
      const button = await screen.findByTestId('configure-btn');

      button.click();

      // then
      await waitFor(() => {
        expect(onAction).to.have.been.calledWith('open-connection-selector');
      });
    });


    it('should show error (linting errors)', async function() {

      // given
      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.8.0'
          }
        },
        diagnostics: [
          { source: 'lint', severity: 'error' }
        ]
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(LINTING_ERRORS_TITLE)).to.exist;
      });
    });


    it('should describe linting errors (linting errors)', async function() {

      // given
      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.8.0'
          }
        },
        diagnostics: [
          { source: 'lint', severity: 'error' }
        ]
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(LINTING_ERRORS_DESCRIPTION)).to.exist;
        expect(screen.getByText(SHOW_PROBLEMS_LABEL)).to.exist;
      });
    });


    it('should show linting error while the connection check is pending', async function() {

      // given
      renderTab(modeler, {
        connectionCheckPending: true,
        diagnostics: [
          { source: 'lint', severity: 'error' }
        ]
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText(LINTING_ERRORS_TITLE)).to.exist;
        expect(screen.queryByText(CANNOT_CONNECT_TITLE)).not.to.exist;
      });
    });


    it('should start execution and open linting panel on click (linting errors)', async function() {

      // given
      const onAction = sinon.spy();
      const emit = sinon.spy();

      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.8.0'
          }
        },
        diagnostics: [
          { source: 'lint', severity: 'error' }
        ],
        onAction,
        emit
      });

      await selectElement(modeler, 'Task_1');

      // when
      const button = await screen.findByTestId('test-task-btn');

      button.click();

      // then
      await waitFor(() => {
        expect(emit).to.have.been.calledWith('taskTesting.started', {
          element: modeler.get('elementRegistry').get('Task_1')
        });
      });

      expect(onAction).to.have.been.calledWith('open-panel', { tab: 'linting' });
    });


    it('should open linting panel on configure click (linting errors)', async function() {

      // given
      const onAction = sinon.spy();

      renderTab(modeler, {
        connectionCheckResult: {
          success: true,
          response: {
            protocol: 'rest',
            gatewayVersion: '8.8.0'
          }
        },
        diagnostics: [
          { source: 'lint', severity: 'error' }
        ],
        onAction
      });

      await selectElement(modeler, 'Task_1');

      // when
      const button = await screen.findByTestId('configure-btn');

      button.click();

      // then
      await waitFor(() => {
        expect(onAction).to.have.been.calledWith('open-panel', { tab: 'linting' });
      });
    });

  });


  describe('Operate URL', function() {

    it('should display Operate link if connection is successful', async function() {

      // given
      renderTab(modeler, {
        config: new Config({
          getForFile: async (file, key) => {
            if (key === 'taskTesting') {
              return {
                input: {},
                output: {
                  Task_1: {
                    success: true,
                    variables: {
                      foo: 'bar'
                    },
                    operateUrl: 'https://operate.camunda.io'
                  }
                }
              };
            }
          }
        })
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.getByText('Open in Operate')).to.exist;
      });
    });


    it('should not display Operate link if connection is not successful', async function() {

      // given
      renderTab(modeler, {
        config: new Config({
          getForFile: async (file, key) => {
            if (key === 'taskTesting') {
              return {
                input: {},
                output: {
                  Task_1: {
                    success: true,
                    variables: {
                      foo: 'bar'
                    },
                    operateUrl: 'https://operate.camunda.io'
                  }
                }
              };
            }
          }
        }),
        connectionCheckResult: {
          success: false,
          reason: 'Foo'
        }
      });

      // when
      await selectElement(modeler, 'Task_1');

      // then
      await waitFor(() => {
        expect(screen.queryByText('Open in Operate')).to.not.exist;
      });
    });
  });

});


// helpers //////////

const mockConnectionCheckResult = {
  success: true,
  response: {
    protocol: 'rest',
    gatewayVersion: '8.8.0'
  }
};

function renderTab(modeler, options = {}) {

  const connectionCheckResult = options.connectionCheckResult || mockConnectionCheckResult;

  const props = {
    injector: modeler.get('injector'),
    zeebeApi: new ZeebeAPI({
      checkConnection: () => {
        return connectionCheckResult;
      }
    }),
    config: new Config({
      getForFile: (file, key) => {
        if (key === 'taskTesting') {
          return {
            input: {},
            output: {}
          };
        }
      }
    }),
    deployment: new Deployment({
      getConnectionForTab: () => {
        return {
          targetType: 'camundaCloud',
          camundaCloudClusterUrl: 'https://yyy-1.zeebe.example.io/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'
        };
      }
    }),
    startInstance: new StartInstance(),
    connectionCheckResult,
    diagnostics: [],
    file: {
      path: 'foo.bpmn'
    },
    onAction: () => {},
    emit: () => {},
    ...options
  };

  const mockSubscribe = (event, listener) => {
    if (event === 'connectionManager.connectionStatusChanged' && connectionCheckResult && !options.connectionCheckPending) {
      setTimeout(() => listener(connectionCheckResult), 0);
    }
    return {
      cancel: () => {}
    };
  };

  const eventsContext = {
    subscribe: mockSubscribe,
    emit: props.emit
  };

  render(
    <EventsContext.Provider value={ eventsContext }>
      <TaskTestingTab
        deployment={ props.deployment }
        startInstance={ props.startInstance }
        zeebeApi={ props.zeebeApi }
        layout={ props.layout }
        diagnostics={ props.diagnostics }
        injector={ props.injector }
        file={ props.file }
        config={ props.config }
        onAction={ props.onAction } />
    </EventsContext.Provider>
  );
}

async function selectElement(modeler, elementId) {
  modeler.get('selection').select(modeler.get('elementRegistry').get(elementId));

  await waitFor(() => {
    const selectedElement = modeler.get('selection').get()[0];
    expect(selectedElement?.id).to.eql(elementId);
  });
}

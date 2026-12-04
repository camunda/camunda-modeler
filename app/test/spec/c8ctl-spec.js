/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

'use strict';

const sinon = require('sinon');

const C8ctl = require('../../lib/c8ctl');

const { createZeebeRouter } = C8ctl;


describe('C8ctl', function() {

  describe('targets', function() {

    it('should map a self-managed endpoint with basic auth', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({
        endpoint: {
          type: 'selfHosted',
          authType: 'basic',
          url: 'http://localhost:8080/v2',
          basicAuthUsername: 'demo',
          basicAuthPassword: 'demo'
        }
      });

      // then
      expect(api.createClusterClient.firstCall.args[0].target).to.eql({
        cluster: {
          baseUrl: 'http://localhost:8080/v2',
          authStrategy: 'BASIC',
          username: 'demo',
          password: 'demo'
        }
      });
    });


    it('should map a SaaS endpoint to OAuth with the Camunda login', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({
        endpoint: {
          type: 'camundaCloud',
          url: 'https://bru-2.zeebe.camunda.io/cluster-id',
          clientId: 'client',
          clientSecret: 'secret',
          audience: 'zeebe.camunda.io'
        }
      });

      // then
      expect(api.createClusterClient.firstCall.args[0].target.cluster).to.include({
        authStrategy: 'OAUTH',
        oAuthUrl: 'https://login.cloud.camunda.io/oauth/token',
        clientId: 'client',
        clientSecret: 'secret'
      });
    });


    it('should target the stored profile of a stored connection', async function() {

      // given
      const api = createApi({ listProfiles: () => ({ items: PROFILES }) });
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({
        endpoint: { ...SAAS_ENDPOINT(), id: 'saas', clientSecret: undefined }
      });
      c8ctl.resetClient();
      await c8ctl.getGatewayVersion({
        endpoint: { ...SELF_MANAGED_ENDPOINT(), id: 'headers' }
      });

      // then
      expect(api.createClusterClient.firstCall.args[0].target).to.eql({ profile: 'SaaS' });
      expect(api.createClusterClient.secondCall.args[0].target).to.eql({ profile: 'With headers' });
    });


    it('should target the cluster for a draft that differs from its profile', async function() {

      // given
      const api = createApi({ listProfiles: () => ({ items: PROFILES }) });
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({
        endpoint: { ...SELF_MANAGED_ENDPOINT(), id: 'headers', url: 'http://draft/v2' }
      });

      // then
      expect(api.createClusterClient.firstCall.args[0].target).to.eql({
        cluster: { baseUrl: 'http://draft/v2', authStrategy: 'NONE' }
      });
    });


    it('should create a new client after a reset', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      await c8ctl.getGatewayVersion({ endpoint: SAAS_ENDPOINT() });

      // when
      c8ctl.resetClient();

      await c8ctl.getGatewayVersion({ endpoint: SAAS_ENDPOINT() });

      // then
      expect(api.createClusterClient).to.have.been.calledTwice;
    });


    it('should reuse one client until the endpoint settings change', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      // when
      await Promise.all([
        c8ctl.getGatewayVersion({ endpoint: SAAS_ENDPOINT() }),
        c8ctl.getGatewayVersion({ endpoint: SAAS_ENDPOINT() })
      ]);
      await c8ctl.getGatewayVersion({ endpoint: SAAS_ENDPOINT() });
      await c8ctl.getGatewayVersion({ endpoint: { ...SAAS_ENDPOINT(), clientSecret: 'changed' } });

      // then
      expect(api.createClusterClient).to.have.been.calledTwice;
      expect(api.getTopology.firstCall.args[0].target).to.eql({
        client: api.createClusterClient.firstCall.returnValue.client
      });
    });

  });


  describe('results', function() {

    it('should return deployments in the shape the renderer reads', async function() {

      // given
      const api = createApi({
        deploy: async () => ({
          deployment: {
            deploymentKey: '1',
            tenantId: '<default>',
            deployments: [
              {
                processDefinition: {
                  processDefinitionId: 'Process_2',
                  processDefinitionVersion: 2,
                  processDefinitionKey: '10',
                  resourceName: 'diagram.bpmn',
                  tenantId: '<default>'
                },
                decisionDefinition: null,
                decisionRequirements: null,
                form: null,
                resource: null
              }
            ]
          },
          files: {},
          unmatchedFiles: []
        })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.deploy({
        endpoint: SELF_MANAGED,
        resourceConfigs: [ { path: '/diagram.bpmn' } ]
      });

      // then
      expect(result.success).to.be.true;
      expect(result.response.deployments).to.have.length(1);
      expect(result.response.deployments[0].process).to.include({
        bpmnProcessId: 'Process_2',
        version: 2,
        processDefinitionKey: '10',
        resourceName: 'diagram.bpmn'
      });
    });


    it('should start an instance of the exact definition', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.startInstance({
        endpoint: SELF_MANAGED,
        processId: 'Process_1',
        processDefinitionKey: '10',
        startInstructions: [ { elementId: 'Task_1' } ]
      });

      // then
      const input = api.createProcessInstance.firstCall.args[0];

      expect(input).to.include({ processDefinitionKey: '10' });
      expect(input).not.to.have.property('processDefinitionId');
      expect(input.startInstructions).to.eql([ { elementId: 'Task_1' } ]);
    });


    it('should search the incidents of the instance and the instances it called', async function() {

      // given
      const api = createApi({
        searchIncidents: async () => ({ items: [ { incidentKey: '30' } ] })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.searchIncidents({
        endpoint: SELF_MANAGED,
        processInstanceKey: '20'
      });

      // then
      expect(result).to.eql({ success: true, response: { items: [ { incidentKey: '30' } ] } });
      expect(api.searchIncidents.firstCall.args[0]).to.include({
        processInstanceKey: '20',
        includeCalled: true
      });
    });

  });


  describe('errors', function() {

    function failingWith(code, problem) {
      return createApi({
        getTopology: async () => {
          throw createC8ctlError(code, problem);
        }
      });
    }

    for (const [ code, endpoint, reason, problem ] of [
      [ 'connection-failed', SELF_MANAGED_ENDPOINT(), 'CONTACT_POINT_UNAVAILABLE' ],
      [ 'connection-failed', SAAS_ENDPOINT(), 'CLUSTER_UNAVAILABLE' ],
      [ 'unauthorized', SELF_MANAGED_ENDPOINT(), 'UNAUTHORIZED' ],
      [ 'unauthorized', SAAS_ENDPOINT(), 'INVALID_CREDENTIALS' ],
      [ 'forbidden', SELF_MANAGED_ENDPOINT(), 'FORBIDDEN' ],
      [ 'request-rejected', SELF_MANAGED_ENDPOINT(), 'CLUSTER_TEMPORARILY_UNAVAILABLE', { status: 503 } ],
      [ 'not-found', SELF_MANAGED_ENDPOINT(), 'NO_REST_API', { status: 404 } ],
      [ 'not-found', SAAS_ENDPOINT(), 'UNKNOWN', { status: 404 } ],
      [ 'unknown', SELF_MANAGED_ENDPOINT(), 'UNKNOWN' ]
    ]) {

      it(`should report <${ code }> on ${ endpoint.type } as ${ reason }`, async function() {

        // given
        const c8ctl = createC8ctl(failingWith(code, problem));

        // when
        const result = await c8ctl.getGatewayVersion({ endpoint });

        // then
        expect(result).to.eql({ success: false, reason });
      });
    }


    it('should rethrow errors that are not c8ctl errors', async function() {

      // given
      const c8ctl = createC8ctl(createApi({
        getTopology: async () => {
          throw new Error('bug');
        }
      }));

      // when
      const error = await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED }).catch(error => error);

      // then
      expect(error.message).to.eql('bug');
    });

  });

});


describe('createZeebeRouter', function() {

  function createRouter() {
    const c8ctl = {
      getGatewayVersion: sinon.stub().resolves('c8ctl'),
      deploy: sinon.stub().resolves('c8ctl')
    };

    return createZeebeRouter(c8ctl);
  }


  it('should call c8ctl', async function() {

    // given
    const route = createRouter();

    // when
    const result = await route('deploy', { endpoint: SELF_MANAGED });

    // then
    expect(result).to.eql('c8ctl');
  });


  it('should check a connection through the gateway version', async function() {

    // given
    const route = createRouter();

    // when
    const result = await route('checkConnection', { endpoint: SELF_MANAGED });

    // then
    expect(result).to.eql('c8ctl');
  });


  for (const [ description, endpoint ] of [
    [ 'a grpc:// URL', { ...SELF_MANAGED_ENDPOINT(), url: 'grpc://localhost:26500' } ],
    [ 'a grpcs:// URL', { ...SELF_MANAGED_ENDPOINT(), url: 'grpcs://zeebe.example.com' } ],
    [ 'the gRPC port', { ...SELF_MANAGED_ENDPOINT(), url: 'http://localhost:26500' } ],
    [ 'a SaaS gRPC URL', { ...SAAS_ENDPOINT(), url: 'https://cluster-id.bru-2.zeebe.camunda.io:443' } ]
  ]) {

    it(`should reject ${ description } without a request`, async function() {

      // given
      const c8ctl = {
        getGatewayVersion: sinon.stub(),
        deploy: sinon.stub()
      };

      const route = createZeebeRouter(c8ctl);

      // when
      const results = [
        await route('checkConnection', { endpoint }),
        await route('deploy', { endpoint })
      ];

      // then
      expect(results.map(({ success, reason }) => ({ success, reason }))).to.eql([
        { success: false, reason: 'GRPC_URL' },
        { success: false, reason: 'GRPC_URL' }
      ]);
      expect(c8ctl.getGatewayVersion).not.to.have.been.called;
      expect(c8ctl.deploy).not.to.have.been.called;
    });
  }


  it('should accept a SaaS REST URL', async function() {

    // given
    const route = createRouter();

    // when
    const result = await route('checkConnection', { endpoint: SAAS_ENDPOINT() });

    // then
    expect(result).to.eql('c8ctl');
  });

});


// helpers //////////

const SELF_MANAGED = SELF_MANAGED_ENDPOINT();

function SELF_MANAGED_ENDPOINT() {
  return { type: 'selfHosted', authType: 'none', url: 'http://localhost:8080/v2' };
}

function SAAS_ENDPOINT() {
  return {
    type: 'camundaCloud',
    url: 'https://bru-2.zeebe.camunda.io/cluster-id',
    clientId: 'client',
    clientSecret: 'secret'
  };
}

const PROFILES = [
  { name: 'modeler:SaaS', id: 'saas', source: 'modeler' },
  {
    name: 'SaaS',
    id: 'saas',
    source: 'c8ctl',
    baseUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
    authStrategy: 'OAUTH',
    clientId: 'client',
    hasClientSecret: true
  },
  {
    name: 'With headers',
    id: 'headers',
    source: 'c8ctl',
    baseUrl: 'http://localhost:8080/v2',
    authStrategy: 'NONE'
  }
];

function createC8ctl(api) {
  return new C8ctl({
    modelerDir: '/tmp',
    fetch: () => {},
    loadApi: () => api
  });
}

function createApi(overrides = {}) {
  return {
    isC8ctlError: (error) => !!error && error.isC8ctlError === true,
    createClusterClient: sinon.spy(({ target }) => ({ client: { target } })),
    getTopology: sinon.stub().resolves({ gatewayVersion: '8.10.0' }),
    createProcessInstance: sinon.stub().resolves({ processInstanceKey: '20' }),
    deploy: sinon.stub().resolves({ deployment: { deploymentKey: '1', deployments: [] } }),
    ...wrapStubs(overrides)
  };
}

function wrapStubs(overrides) {
  return Object.fromEntries(
    Object.entries(overrides).map(([ name, fn ]) => [ name, sinon.spy(fn) ])
  );
}

function createC8ctlError(code, problem) {
  return {
    isC8ctlError: true,
    code,
    message: code,
    ...(problem ? { problem } : {}),
    toJSON() {
      return { code };
    }
  };
}

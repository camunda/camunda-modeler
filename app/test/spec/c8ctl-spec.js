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

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const sinon = require('sinon');
const undici = require('undici');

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


    it('should map a self-managed endpoint with OAuth', async function() {

      // given
      const api = createApi();
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED_OAUTH_ENDPOINT() });

      // then
      expect(api.createClusterClient.firstCall.args[0].target.cluster).to.include({
        baseUrl: 'https://camunda.example.com/v2',
        authStrategy: 'OAUTH',
        clientId: 'client',
        clientSecret: 'secret',
        oAuthUrl: 'https://login.example.com/oauth/token',
        audience: 'orchestration-api'
      });
    });


    it('should create a new client after creating one failed', async function() {

      // given
      const api = createApi({
        createClusterClient: sinon.stub()
          .onFirstCall().rejects(createC8ctlError('invalid-config'))
          .callsFake(async ({ target }) => ({ client: { target } }))
      });
      const c8ctl = createC8ctl(api);

      await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED });

      // when
      const result = await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED });

      // then
      expect(result.success).to.be.true;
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


    it('should return decision and form deployments in the shape the renderer reads', async function() {

      // given
      const api = createApi({
        deploy: async () => ({
          deployment: {
            deploymentKey: '1',
            deployments: [
              {
                decisionDefinition: {
                  decisionDefinitionId: 'Decision_1',
                  name: 'Decision 1',
                  decisionRequirementsId: 'Definitions_1',
                  decisionDefinitionKey: '11'
                }
              },
              {
                decisionRequirements: {
                  decisionRequirementsId: 'Definitions_1',
                  decisionRequirementsName: 'Decisions'
                }
              },
              {
                form: { formId: 'Form_1' }
              }
            ]
          }
        })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.deploy({
        endpoint: SELF_MANAGED,
        resourceConfigs: [ { path: '/decision.dmn' }, { path: '/form.form' } ]
      });

      // then
      const [ decision, decisionRequirements, form ] = result.response.deployments;

      expect(decision.decision).to.include({
        decisionId: 'Decision_1',
        dmnDecisionId: 'Decision_1',
        dmnDecisionName: 'Decision 1',
        dmnDecisionRequirementsId: 'Definitions_1',
        decisionKey: '11'
      });
      expect(decisionRequirements.decisionRequirements).to.include({
        dmnDecisionRequirementsId: 'Definitions_1',
        dmnDecisionRequirementsName: 'Decisions'
      });
      expect(form).to.eql({ form: { formId: 'Form_1' } });
    });


    it('should deploy the given files without selecting them again', async function() {

      // given
      const api = createApi({
        deploy: sinon.stub().resolves({ deployment: { deploymentKey: '1', deployments: [] } })
      });
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.deploy({
        endpoint: SELF_MANAGED,
        resourceConfigs: [ { path: '/project/draft.bpmn' } ]
      });

      // then
      // a file excluded by `.c8ignore` still deploys on its own
      expect(api.deploy.firstCall.args[2]).to.eql({
        plan: [ { kind: 'file', path: '/project/draft.bpmn', inDescriptorProject: true } ]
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


    it('should get the own authorizations and whether they are enabled', async function() {

      // given
      const api = createApi({
        searchAuthorizations: async () => ({ items: [], authorizationsEnabled: false })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.getAuthorizations({
        endpoint: SELF_MANAGED,
        resourceType: 'CLUSTER_VARIABLE'
      });

      // then
      expect(result).to.eql({
        success: true,
        response: { items: [], authorizationsEnabled: false }
      });
      expect(api.searchAuthorizations.firstCall.args[0]).to.include({
        own: true,
        resourceType: 'CLUSTER_VARIABLE'
      });
    });


    it('should reuse the cluster client of other calls', async function() {

      // given
      const api = createApi({
        searchClusterVariables: async () => ({ items: [] })
      });
      const c8ctl = createC8ctl(api);

      // when
      await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED });
      await c8ctl.searchClusterVariables({ endpoint: SELF_MANAGED });

      // then
      expect(api.createClusterClient).to.have.been.calledOnce;
      expect(api.searchClusterVariables.firstCall.args[0].target).to.eql({
        client: api.createClusterClient.firstCall.returnValue.client
      });
    });


    it('should search cluster variables by metadata', async function() {

      // given
      const api = createApi({
        searchClusterVariables: async () => ({ items: [ { name: 'API_KEY' } ] })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.searchClusterVariables({
        endpoint: SELF_MANAGED,
        filter: {
          metadata: {
            kind: { '$eq': 'CREDENTIAL' },
            configurationTemplate: { '$eq': 'io.camunda:http' }
          }
        }
      });

      // then
      expect(result).to.eql({ success: true, response: { items: [ { name: 'API_KEY' } ] } });
      expect(api.searchClusterVariables.firstCall.args[0].metadata).to.eql({
        kind: 'CREDENTIAL',
        configurationTemplate: 'io.camunda:http'
      });
    });


    it('should report the status of a rejected cluster variable search', async function() {

      // given
      const c8ctl = createC8ctl(createApi({
        searchClusterVariables: async () => {
          throw createC8ctlError('not-found', { status: 404 });
        }
      }));

      // when
      const result = await c8ctl.searchClusterVariables({ endpoint: SELF_MANAGED });

      // then
      expect(result).to.eql({ success: false, reason: 'UNKNOWN', status: 404 });
    });


    it('should list secret references', async function() {

      // given
      const api = createApi({
        listSecrets: async () => ({ references: [ 'camunda.secrets.API_KEY' ] })
      });
      const c8ctl = createC8ctl(api);

      // when
      const result = await c8ctl.listSecrets({ endpoint: SELF_MANAGED });

      // then
      expect(result).to.eql({
        success: true,
        response: { references: [ 'camunda.secrets.API_KEY' ] }
      });
    });

  });


  describe('errors', function() {

    function failingWith(code, problem, field) {
      return createApi({
        getTopology: async () => {
          throw createC8ctlError(code, problem, field);
        }
      });
    }

    for (const [ code, endpoint, reason, problem, field ] of [
      [ 'connection-failed', SELF_MANAGED_ENDPOINT(), 'CONTACT_POINT_UNAVAILABLE' ],
      [ 'connection-failed', SAAS_ENDPOINT(), 'CLUSTER_UNAVAILABLE' ],
      [ 'connection-failed', SELF_MANAGED_OAUTH_ENDPOINT(), 'OAUTH_URL', undefined, 'oAuthUrl' ],
      [ 'connection-failed', SAAS_ENDPOINT(), 'OAUTH_URL', undefined, 'oAuthUrl' ],
      [ 'unauthorized', SELF_MANAGED_ENDPOINT(), 'UNAUTHORIZED' ],
      [ 'unauthorized', SAAS_ENDPOINT(), 'INVALID_CREDENTIALS' ],
      [ 'forbidden', SELF_MANAGED_ENDPOINT(), 'FORBIDDEN' ],
      [ 'invalid-connection', SELF_MANAGED_OAUTH_ENDPOINT(), 'OAUTH_URL' ],
      [ 'request-rejected', SELF_MANAGED_ENDPOINT(), 'CLUSTER_TEMPORARILY_UNAVAILABLE', { status: 502 } ],
      [ 'request-rejected', SELF_MANAGED_ENDPOINT(), 'CLUSTER_TEMPORARILY_UNAVAILABLE', { status: 503 } ],
      [ 'request-rejected', SELF_MANAGED_ENDPOINT(), 'CLUSTER_TEMPORARILY_UNAVAILABLE', { status: 504 } ],
      [ 'not-found', SELF_MANAGED_ENDPOINT(), 'NO_REST_API', { status: 404 } ],
      [ 'not-found', SAAS_ENDPOINT(), 'UNKNOWN', { status: 404 } ],
      [ 'unknown', SELF_MANAGED_ENDPOINT(), 'UNKNOWN' ]
    ]) {

      it(`should report <${ code }>${ field ? ` on field <${ field }>` : '' } on ${ endpoint.type } as ${ reason }`, async function() {

        // given
        const c8ctl = createC8ctl(failingWith(code, problem, field));

        // when
        const result = await c8ctl.getGatewayVersion({ endpoint });

        // then
        expect(result).to.eql({ success: false, reason });
      });
    }


    it('should return the c8ctl error of a failed deployment', async function() {

      // given
      const detail = "'c7.bpmn': Must have exactly one 'zeebe:taskDefinition' extension element";

      const c8ctl = createC8ctl(createApi({
        deploy: async () => {
          throw createC8ctlError('deployment-rejected', { status: 400, detail });
        }
      }));

      // when
      const result = await c8ctl.deploy({
        endpoint: SELF_MANAGED,
        resourceConfigs: [ { path: '/c7.bpmn' } ]
      });

      // then
      expect(result).to.eql({
        success: false,
        response: {
          code: 'deployment-rejected',
          message: 'deployment-rejected',
          detail,
          details: detail
        }
      });
    });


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


  describe('certificates', function() {

    const CERTIFICATE = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';

    let tmpDir;

    beforeEach(function() {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c8ctl-spec-'));

      sinon.spy(undici, 'EnvHttpProxyAgent');
    });

    afterEach(function() {
      sinon.restore();

      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    function createC8ctlWithCertificate(certificatePath) {
      return new C8ctl({
        modelerDir: tmpDir,
        flags: { get: name => name === 'zeebe-ssl-certificate' ? certificatePath : undefined },
        loadApi: () => createApi()
      });
    }


    it('should trust the certificate of the <zeebe-ssl-certificate> flag', async function() {

      // given
      const certificatePath = path.join(tmpDir, 'cert.pem');

      fs.writeFileSync(certificatePath, CERTIFICATE);

      const c8ctl = createC8ctlWithCertificate(certificatePath);

      // when
      await c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED });

      // then
      expect(undici.EnvHttpProxyAgent.firstCall.args[0].connect.ca).to.include(CERTIFICATE);
    });

  });


  describe('proxy', function() {

    const PROXY_ENV = [ 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy' ];

    let savedEnv, target, proxy, proxiedHosts;

    beforeEach(async function() {
      savedEnv = Object.fromEntries(PROXY_ENV.map(name => [ name, process.env[name] ]));
      PROXY_ENV.forEach(name => delete process.env[name]);

      target = await listen(http.createServer((request, response) => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ gatewayVersion: '8.10.0' }));
      }));

      proxiedHosts = [];

      // tunnels every CONNECT to the target, whatever host it asks for
      proxy = await listen(http.createServer().on('connect', (request, socket) => {
        proxiedHosts.push(request.url.split(':')[0]);

        const upstream = net.connect(target.address().port, '127.0.0.1', () => {
          socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          upstream.pipe(socket);
          socket.pipe(upstream);
        });

        upstream.on('error', () => socket.destroy());
      }));

      process.env.HTTP_PROXY = `http://127.0.0.1:${ proxy.address().port }`;
    });

    afterEach(function() {
      PROXY_ENV.forEach(name => {
        if (savedEnv[name] === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = savedEnv[name];
        }
      });

      target.close();
      proxy.close();
    });

    function getGatewayVersion(host) {
      const c8ctl = createC8ctlWithFetch(createApi({
        getTopology: async (input, context) => {
          const response = await context.fetch(`http://${ host }:${ target.address().port }/v2/topology`);

          return response.json();
        }
      }));

      return c8ctl.getGatewayVersion({ endpoint: SELF_MANAGED });
    }


    it('should connect through the proxy of <HTTP_PROXY>', async function() {

      // when
      const result = await getGatewayVersion('cluster.example');

      // then
      expect(result.success).to.be.true;
      expect(proxiedHosts).to.eql([ 'cluster.example' ]);
    });


    it('should not proxy localhost', async function() {

      // when
      const result = await getGatewayVersion('localhost');

      // then
      expect(result.success).to.be.true;
      expect(proxiedHosts).to.be.empty;
    });


    it('should not proxy the hosts of <NO_PROXY>', async function() {

      // given
      process.env.NO_PROXY = 'cluster.example';

      // when
      await getGatewayVersion('cluster.example').catch(() => {});

      // then
      expect(proxiedHosts).to.be.empty;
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

function SELF_MANAGED_OAUTH_ENDPOINT() {
  return {
    type: 'selfHosted',
    authType: 'oauth',
    url: 'https://camunda.example.com/v2',
    clientId: 'client',
    clientSecret: 'secret',
    oauthURL: 'https://login.example.com/oauth/token',
    audience: 'orchestration-api'
  };
}

function SAAS_ENDPOINT() {
  return {
    type: 'camundaCloud',
    url: 'https://bru-2.zeebe.camunda.io/cluster-id',
    clientId: 'client',
    clientSecret: 'secret'
  };
}

function createC8ctlWithFetch(api) {
  return new C8ctl({
    modelerDir: os.tmpdir(),
    loadApi: () => api
  });
}

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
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

function createC8ctlError(code, problem, field) {
  return {
    isC8ctlError: true,
    code,
    message: code,
    ...(problem ? { problem } : {}),
    ...(field ? { field } : {}),
    toJSON() {
      return { code };
    }
  };
}

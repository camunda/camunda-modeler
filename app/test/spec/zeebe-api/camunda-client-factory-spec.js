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
const fs = require('fs');
const CamundaClientFactory = require('../../../lib/zeebe-api/camunda-client-factory');
const {
  ENDPOINT_TYPES
} = require('../../../lib/zeebe-api/constants');

const { setupSystemCertificatesStub } = require('./helper');

describe('CamundaClientFactory', function() {

  // TODO(barmac): remove when system certificates are tested
  setupSystemCertificatesStub();

  let Camunda8, flags, log, clients;
  let mockCamundaClient, mockRestClient;

  beforeEach(function() {

    mockRestClient = {
      getTopology: sinon.stub()
    };

    mockCamundaClient = {
      getCamundaRestClient: sinon.stub().returns(mockRestClient),
      closeAllClients: sinon.stub()
    };

    Camunda8 = sinon.stub().returns(mockCamundaClient);

    flags = {
      get: sinon.stub()
    };

    log = {
      debug: sinon.stub(),
      warn: sinon.stub(),
      error: sinon.stub()
    };

    clients = new CamundaClientFactory(fs, Camunda8, flags, log);
  });


  describe('#getSupportedCamundaClients', function() {

    it('should return the REST client', async function() {

      // given
      const endpoint = {
        type: ENDPOINT_TYPES.SELF_HOSTED,
        url: 'http://localhost:8080'
      };

      // when
      const result = await clients.getSupportedCamundaClients(endpoint);

      // then
      expect(result).to.deep.equal({
        camundaRestClient: mockRestClient
      });
      expect(Camunda8.firstCall.args[0].ZEEBE_REST_ADDRESS).to.equal('http://localhost:8080');
    });


    it('should reuse cached client for unchanged endpoint', async function() {

      // given
      const endpoint = {
        type: ENDPOINT_TYPES.SELF_HOSTED,
        url: 'http://localhost:8080'
      };

      // when
      await clients.getSupportedCamundaClients(endpoint);
      await clients.getSupportedCamundaClients({ ...endpoint });

      // then
      expect(Camunda8).to.have.been.calledOnce;
      expect(mockCamundaClient.closeAllClients).not.to.have.been.called;
    });


    it('should recreate client for changed endpoint', async function() {

      // given
      const endpoint = {
        type: ENDPOINT_TYPES.SELF_HOSTED,
        url: 'http://localhost:8080'
      };

      // when
      await clients.getSupportedCamundaClients(endpoint);
      await clients.getSupportedCamundaClients({ ...endpoint, url: 'http://localhost:9090' });

      // then
      expect(Camunda8).to.have.been.calledTwice;
      expect(mockCamundaClient.closeAllClients).to.have.been.called;
    });

  });

});

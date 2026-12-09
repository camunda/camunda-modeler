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

const ConnectionProfiles = require('../../lib/c8ctl/connection-profiles');


describe('ConnectionProfiles', function() {

  describe('#list', function() {

    it('should list profiles as connections without secrets', async function() {

      // given
      const connectionProfiles = new ConnectionProfiles(createC8ctl([
        {
          id: 'saas',
          name: 'SaaS',
          baseUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
          authStrategy: 'OAUTH',
          clientId: 'client',
          hasClientSecret: true
        },
        {
          id: 'basic',
          name: 'Basic',
          targetType: 'selfHosted',
          baseUrl: 'http://localhost:8080/v2',
          authStrategy: 'BASIC',
          username: 'demo',
          hasPassword: true
        }
      ]));

      // when
      const connections = await connectionProfiles.list();

      // then
      expect(connections).to.eql([
        {
          id: 'saas',
          name: 'SaaS',
          targetType: 'camundaCloud',
          camundaCloudClusterUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
          camundaCloudClientId: 'client',
          hasClientSecret: true
        },
        {
          id: 'basic',
          name: 'Basic',
          targetType: 'selfHosted',
          contactPoint: 'http://localhost:8080/v2',
          authType: 'basic',
          basicAuthUsername: 'demo',
          hasPassword: true
        }
      ]);
    });


    it('should give a profile without an id one', async function() {

      // given
      const c8ctl = createC8ctl([
        { name: 'local', baseUrl: 'http://localhost:8080/v2', authStrategy: 'NONE' }
      ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      // when
      const [ connection ] = await connectionProfiles.list();

      // then
      expect(connection.id).to.exist;
      expect(c8ctl.profiles[0].id).to.eql(connection.id);
    });


    it('should drop the cached cluster client', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      // when
      await connectionProfiles.list();

      // then
      // a secret or header changed through the CLI applies to the next call
      expect(c8ctl.resetClient).to.have.been.calledOnce;
    });

  });


  describe('#save', function() {

    it('should update only the changed fields and keep the stored secret', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      c8ctl.resetClient.resetHistory();

      // when
      await connectionProfiles.save([ { ...connection, name: 'Renamed', tenantId: 'tenant' } ]);

      // then
      expect(c8ctl.updateProfile).to.have.been.calledOnceWith('Basic', {
        name: 'Renamed',
        tenantId: 'tenant'
      });
      expect(c8ctl.resetClient).to.have.been.calledOnce;
    });


    it('should keep changes made elsewhere and fields the Modeler does not show', async function() {

      // given
      const c8ctl = createC8ctl([ {
        id: 'saas',
        name: 'SaaS',
        baseUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
        authStrategy: 'OAUTH',
        clientId: 'client',
        audience: 'zeebe.camunda.io',
        hasClientSecret: true
      } ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      c8ctl.profiles[0].tenantId = 'set-elsewhere';

      // when
      await connectionProfiles.save([ { ...connection, name: 'Renamed' } ]);

      // then
      expect(c8ctl.updateProfile).to.have.been.calledOnceWith('SaaS', { name: 'Renamed' });
    });


    it('should drop the stored secret if the stored URL differs from the saved one', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      // a save that failed left the stored profile unchanged
      c8ctl.updateProfile = sinon.stub().rejects(new Error('invalid'));

      await connectionProfiles.save([ { ...connection, contactPoint: 'http://other/v2', tenantId: 1 } ]);

      c8ctl.updateProfile = sinon.spy(async () => {});

      // when
      await connectionProfiles.save([ { ...connection, contactPoint: 'http://other/v2' } ]);

      // then
      expect(c8ctl.updateProfile.firstCall.args[1]).to.include({
        baseUrl: 'http://other/v2',
        password: null
      });
    });


    it('should drop the stored secret if its URL changes without a new one', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      // when
      await connectionProfiles.save([ { ...connection, contactPoint: 'http://other/v2' } ]);

      // then
      expect(c8ctl.updateProfile.firstCall.args[1]).to.include({
        baseUrl: 'http://other/v2',
        password: null
      });
    });


    it('should keep a secret the CLI added when the authentication changed elsewhere', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      Object.assign(c8ctl.profiles[0], {
        authStrategy: 'OAUTH',
        clientId: 'client',
        hasClientSecret: true,
        hasPassword: undefined
      });

      // when
      await connectionProfiles.save([ { ...connection, name: 'Renamed' } ]);

      // then
      expect(c8ctl.updateProfile).to.have.been.calledOnceWith('Basic', { name: 'Renamed' });
    });


    it('should report a save that failed as a whole', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);
      const failed = sinon.spy();

      connectionProfiles.on('save:failed', failed);

      const stored = await connectionProfiles.list();

      c8ctl.listProfiles = sinon.stub().rejects(new Error('profiles.json is corrupt'));

      // when
      let error;

      try {
        await connectionProfiles.save([]);
      } catch (err) {
        error = err;
      }

      // then
      expect(error.message).to.equal('profiles.json is corrupt');
      expect(failed).to.have.been.calledOnceWith([ { message: 'profiles.json is corrupt' } ]);
      expect(connectionProfiles.getStored()).to.eql(stored);
    });


    it('should replace the stored secret with an entered one', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const [ connection ] = await connectionProfiles.list();

      // when
      await connectionProfiles.save([ { ...connection, basicAuthPassword: 'new' } ]);

      // then
      expect(c8ctl.updateProfile.firstCall.args[1]).to.include({ password: 'new' });
    });


    it('should not write unchanged connections', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const connections = await connectionProfiles.list();

      c8ctl.resetClient.resetHistory();

      // when
      const result = await connectionProfiles.save(connections.map(connection => ({ ...connection })));

      // then
      expect(result).to.eql({ removed: [], changed: false });
      expect(c8ctl.updateProfile).not.to.have.been.called;
      expect(c8ctl.resetClient).not.to.have.been.called;
    });


    it('should add a new connection with its secret', async function() {

      // given
      const c8ctl = createC8ctl([]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      await connectionProfiles.list();

      // when
      await connectionProfiles.save([ {
        id: 'saas',
        name: 'SaaS',
        targetType: 'camundaCloud',
        camundaCloudClusterUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
        camundaCloudClientId: 'client',
        camundaCloudClientSecret: 'secret'
      } ]);

      // then
      expect(c8ctl.addProfile).to.have.been.calledOnceWith({
        id: 'saas',
        name: 'SaaS',
        targetType: 'camundaCloud',
        baseUrl: 'https://bru-2.zeebe.camunda.io/cluster-id',
        authStrategy: 'OAUTH',
        clientId: 'client',
        clientSecret: 'secret',
        oAuthUrl: 'https://login.cloud.camunda.io/oauth/token'
      });
    });


    it('should not add a connection again that was removed outside the Modeler', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      const connections = await connectionProfiles.list();

      c8ctl.profiles = [];

      // when
      await connectionProfiles.save(connections);

      // then
      expect(c8ctl.addProfile).not.to.have.been.called;
    });


    it('should report connections that could not be saved', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);
      const failed = sinon.spy();

      connectionProfiles.on('save:failed', failed);

      const [ connection ] = await connectionProfiles.list();

      c8ctl.updateProfile = sinon.stub().rejects(new Error('Profile \'Other\' already exists'));

      // when
      await connectionProfiles.save([ { ...connection, name: 'Other' } ]);

      // then
      expect(failed).to.have.been.calledOnceWith([
        { name: 'Other', message: 'Profile \'Other\' already exists' }
      ]);
    });


    it('should not save before the profiles were read', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      // when
      await connectionProfiles.save([]);

      // then
      expect(c8ctl.removeProfile).not.to.have.been.called;
    });


    it('should remove a removed connection, but not a profile the Modeler does not know', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      await connectionProfiles.list();

      c8ctl.profiles.push({ id: 'cli', name: 'Added through the CLI', baseUrl: 'http://cli/v2' });

      // when
      const { removed } = await connectionProfiles.save([]);

      // then
      expect(removed).to.eql([ 'basic' ]);
      expect(c8ctl.removeProfile).to.have.been.calledOnceWith('Basic');
    });

  });


  describe('#import', function() {

    it('should add connections without a profile under a unique name', async function() {

      // given
      const c8ctl = createC8ctl([ BASIC_PROFILE() ]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      // when
      await connectionProfiles.import([
        { id: 'basic', name: 'Basic', targetType: 'selfHosted', contactPoint: 'http://other/v2', authType: 'none' },
        { id: 'other', name: 'Basic', targetType: 'selfHosted', contactPoint: 'http://other/v2', authType: 'none' },
        { id: 'unnamed', targetType: 'selfHosted', contactPoint: 'http://unnamed/v2', authType: 'none' }
      ]);

      // then
      expect(c8ctl.profiles.map(({ id, name }) => ({ id, name }))).to.eql([
        { id: 'basic', name: 'Basic' },
        { id: 'other', name: 'Basic (2)' },
        { id: 'unnamed', name: 'Unnamed connection' }
      ]);
    });


    it('should add http:// to a self-managed address without a scheme', async function() {

      // given
      const c8ctl = createC8ctl([]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      // when
      await connectionProfiles.import([
        { id: 'legacy', name: 'Legacy', targetType: 'selfHosted', contactPoint: 'localhost:8080/v2', authType: 'none' },
        { id: 'https', name: 'HTTPS', targetType: 'selfHosted', contactPoint: 'https://camunda.example.com/v2', authType: 'none' }
      ]);

      // then
      expect(c8ctl.profiles.map(({ baseUrl }) => baseUrl)).to.eql([
        'http://localhost:8080/v2',
        'https://camunda.example.com/v2'
      ]);
    });


    it('should skip a connection c8ctl rejects, but stop on other errors', async function() {

      // given
      const c8ctl = createC8ctl([]);
      const connectionProfiles = new ConnectionProfiles(c8ctl);

      c8ctl.addProfile = sinon.stub()
        .onFirstCall().rejects(Object.assign(new Error('Base URL must not be empty.'), { code: 'invalid-input' }))
        .onSecondCall().rejects(Object.assign(new Error('EACCES'), { code: 'EACCES' }));

      // when
      let error;

      try {
        await connectionProfiles.import([
          { id: 'empty', name: 'Empty', targetType: 'selfHosted', authType: 'none' },
          { id: 'other', name: 'Other', targetType: 'selfHosted', contactPoint: 'http://other/v2', authType: 'none' }
        ]);
      } catch (err) {
        error = err;
      }

      // then
      expect(error.code).to.equal('EACCES');
      expect(c8ctl.addProfile).to.have.been.calledTwice;
    });

  });

});


// helpers //////////

function BASIC_PROFILE() {
  return {
    id: 'basic',
    name: 'Basic',
    targetType: 'selfHosted',
    baseUrl: 'http://localhost:8080/v2',
    authStrategy: 'BASIC',
    username: 'demo',
    hasPassword: true
  };
}

/**
 * A c8ctl adapter with profiles in memory.
 */
function createC8ctl(profiles) {
  const c8ctl = {
    profiles,
    listProfiles: async () => c8ctl.profiles.map(profile => ({ ...profile })),
    addProfile: sinon.spy(async profile => {
      c8ctl.profiles.push(profile);
    }),
    updateProfile: sinon.spy(async (name, update) => {
      const profile = c8ctl.profiles.find(profile => profile.name === name);

      Object.assign(profile, update);
    }),
    removeProfile: sinon.spy(async name => {
      c8ctl.profiles = c8ctl.profiles.filter(profile => profile.name !== name);
    }),
    resetClient: sinon.spy()
  };

  return c8ctl;
}

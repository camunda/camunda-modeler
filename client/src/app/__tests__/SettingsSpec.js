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

import Settings from '../Settings';
import { Flags } from '../../util';


const settingsMock = {
  id: 'test',
  title: 'Test',
  properties: {
    'test.enabled': {
      type: 'boolean',
      label: 'Enabled',
      default: true,
    },
    'test.name': {
      type: 'text',
      label: 'Name',
      default: 'test',
    },
    'test.flag': {
      type: 'boolean',
      label: 'Flag',
      default: false,
      flag: 'test-flag'
    },
  }
};

describe('Settings', function() {

  let settings;

  const configSpy = {
    get: sinon.spy(),
    set: sinon.spy(),
  };

  this.beforeEach(function() {
    settings = new Settings({
      config: configSpy
    });
  });

  describe('register', function() {

    it('should register and return values', function() {

      // when
      const values = settings.register(settingsMock);

      // then
      expect(values).to.deep.equal({
        'test.enabled': true,
        'test.name': 'test',
        'test.flag': false
      });
    });
  });


  describe('schema', function() {

    afterEach(function() {
      sinon.restore();
    });

    it('should return the registered schema for all settings', function() {

      // given
      settings.register(settingsMock);

      // when
      const schema = settings.getSchema();

      // then
      const expected = { test: { ...settingsMock, description: undefined, sections: undefined } };
      expect(schema).to.deep.equal(expected);
    });


    it('should return the registered schema for specified setting', function() {

      // given
      settings.register(settingsMock);

      // when
      const schema = settings.getSchema('test.enabled');

      // then
      const expected = { ...settingsMock.properties['test.enabled'] };
      expect(schema).to.deep.equal(expected);
    });


    it('should register description when provided', function() {

      // given
      const settingsWithDescription = {
        ...settingsMock,
        description: 'Test description'
      };

      // when
      settings.register(settingsWithDescription);
      const schema = settings.getSchema();

      // then
      expect(schema[settingsMock.id].description).to.equal('Test description');
    });


    it('should register sections when provided', function() {

      // given
      const settingsWithSections = {
        ...settingsMock,
        sections: {
          general: {
            title: 'General Settings'
          },
          advanced: {
            title: 'Advanced Settings',
            description: 'Advanced options'
          }
        }
      };

      // when
      settings.register(settingsWithSections);
      const schema = settings.getSchema();

      // then
      expect(schema[settingsMock.id].sections).to.deep.equal(settingsWithSections.sections);
    });


    it('should skip already registered properties and warn', function() {

      // given
      settings.register(settingsMock);
      const warnSpy = sinon.spy(console, 'warn');

      // when
      settings.register({
        ...settingsMock,
        properties: {
          'test.enabled': {
            type: 'boolean',
            label: 'Overridden',
            default: false,
          }
        }
      });

      // then
      expect(warnSpy).to.have.been.calledWith(
        'Setting with key test.enabled is already registered. Skipping.'
      );
      expect(settings.getSchema('test.enabled').label).to.equal('Enabled');
    });


    it('should add new properties to an existing group', function() {

      // given
      settings.register(settingsMock);

      // when
      const newProperty = {
        'test.new': {
          type: 'text',
          label: 'New',
          default: 'new'
        }
      };

      settings.register({ ...settingsMock, properties: {
        ...newProperty
      } });

      const schema = settings.getSchema();

      // then
      const expected = { ...settingsMock.properties, ...newProperty };
      expect(schema[settingsMock.id].properties).to.deep.equal(expected);
    });


    it('should throw error when property ID does not start with group ID', function() {

      // given
      settings.register(settingsMock);

      // then
      expect(() => {
        settings.register({ ...settingsMock, id: 'another' });
      }).to.throw();
    });


    it('should throw error when group has no ID', function() {

      // given
      const group = {
        title: 'Test',
        properties: {}
      };

      // then
      expect(() => {
        settings.register(group);
      }).to.throw();
    });
  });


  describe('get and set', function() {

    it('should return the default values for all settings', function() {

      // given
      settings.register(settingsMock);

      // when
      const values = settings.get();

      // then
      expect(values).to.deep.equal({
        'test.enabled': true,
        'test.name': 'test',
        'test.flag': false
      });
    });


    it('should return the default value for the specified setting', function() {

      // given
      settings.register(settingsMock);

      // when
      const value = settings.get('test.name');

      // then
      expect(value).to.equal('test');
    });


    it('should return value set by a flag', function() {

      // given
      Flags.init({
        'test-flag': true
      });
      settings.register(settingsMock);

      // when
      const value = settings.get('test.flag');

      // then
      expect(value).to.equal(true);
    });


    it('should return the set value for the specified setting', function() {

      // given
      settings.register(settingsMock);
      settings.set({ 'test.name': 'foo' });

      // when
      const value = settings.get('test.name');

      // then
      expect(value).to.equal('foo');
    });


    it('should throw when key does not exist', function() {

      // given
      const key = 'test.invalid';

      // when
      settings.register(settingsMock);

      // then
      const get = () => settings.get(key);

      // expect error to contain the invalid key
      expect(get).to.throw(key);
    });
  });


  describe('subscribe', function() {

    it('should call the listener when the setting is changed', function() {

      // given
      const listener = sinon.spy();

      settings.register(settingsMock);
      settings.subscribe('test.name', listener);

      // when
      settings.set({ 'test.name': 'foo' });

      // then
      expect(listener).to.have.been.calledWith({ value: 'foo' });
    });


    it('should call the listener when the setting is registered', function() {

      // given
      const listener = sinon.spy();
      settings.subscribe('test.name', listener);

      // when
      settings.register(settingsMock);

      // then
      expect(listener).to.have.been.calledWith({ value: 'test' });
    });


    it('should unsubscribe the listener', function() {

      // given
      const listener = sinon.spy();

      settings.register(settingsMock);
      const unsubscribe = settings.subscribe('test.name', listener);

      // when
      unsubscribe();
      settings.set({ 'test.name': 'foo' });

      // then
      expect(listener).to.not.have.been.called;
    });


    it('should apply the values the backend returns as stored', async function() {

      // given
      const listener = sinon.spy();

      const settings = new Settings({
        config: {
          get: sinon.stub().resolves({}),
          set: sinon.stub().resolves({ 'test.name': 'stored' })
        }
      });

      settings.register(settingsMock);
      settings.subscribe('test.name', listener);

      // when
      settings.set({ 'test.name': 'entered' });

      await settings._save();

      // then
      expect(settings.get('test.name')).to.equal('stored');
      expect(listener).to.have.been.calledWith({ value: 'stored' });
    });


    it('should read the given settings again', async function() {

      // given
      const listener = sinon.spy();
      const get = sinon.stub().resolves({});

      const settings = new Settings({
        config: { get, set: sinon.stub().resolves() }
      });

      settings.register(settingsMock);
      settings.subscribe('test.name', listener);

      await settings._load();
      listener.resetHistory();

      get.resolves({ 'test.name': 'changed', 'test.enabled': false });

      // when
      await settings.reload([ 'test.name' ]);

      // then
      expect(settings.get('test.name')).to.equal('changed');
      expect(settings.get('test.enabled')).to.be.true;
      expect(listener).to.have.been.calledOnceWith({ value: 'changed' });
    });


    it('should keep a change made while saving', async function() {

      // given
      const saves = [];

      const settings = new Settings({
        config: {
          get: sinon.stub().resolves({}),
          set: () => new Promise(resolve => saves.push(resolve))
        }
      });

      settings.register(settingsMock);

      const saving = settings._save();

      // when
      settings.set({ 'test.name': 'newer' });

      saves[0]({ 'test.name': 'stored' });
      await saving;

      // then
      expect(settings.get('test.name')).to.equal('newer');
    });


    it('should NOT fail loading because of a listener of an unregistered setting', async function() {

      // given
      const listener = sinon.spy();

      const settings = new Settings({
        config: {
          get: sinon.stub().resolves({ 'test.name': 'foo' }),
          set() {}
        }
      });

      settings.register(settingsMock);
      settings.subscribe('other.name', sinon.spy());
      settings.subscribe('test.name', listener);

      // when
      await settings._load();

      // then
      expect(listener).to.have.been.calledWith({ value: 'foo' });
    });

  });
});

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

const path = require('path');
const proxyquire = require('proxyquire');

const Plugins = require('../../lib/plugins');

const { isLocalFile } = Plugins;


describe('Plugins', function() {

  it('should instantiate with empty path', function() {
    new Plugins();
    new Plugins({});
  });


  describe('register plugins', function() {

    it('should init with empty paths', function() {

      // when
      const plugins = new Plugins();

      // then
      const registeredPlugins = plugins.getAll();

      expect(registeredPlugins).to.be.empty;
    });


    it('should scan plug-in files', function() {

      // when
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/register'
        ]
      });

      // then
      const registeredPlugins = plugins.getAll();

      expect(registeredPlugins.map(({ name, error }) => [ name, error ])).to.eql([
        [ 'broken-menu', true ],
        [ 'escaping-lint-rules', true ],
        [ 'ghost-lint-rules', true ],
        [ 'ghost-paths', true ],
        [ 'OK', undefined ],
        [ 'remote-lint-rules', true ],
        [ 'with-lint-rules', undefined ],
        [ 'with-script', undefined ],
        [ 'with-style', undefined ]
      ]);
    });


    it('should resolve lint rules', function() {

      // when
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/register'
        ]
      });

      // then
      const plugin = plugins.getAll().find(({ name }) => name === 'with-lint-rules');

      expect(plugin.lintRules).to.eql(
        path.posix.join(plugin.base, './lint-rules.js')
      );
    });


    it('should not expose missing lint rules', function() {

      // when
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/register'
        ]
      });

      // then
      const plugin = plugins.getAll().find(({ name }) => name === 'ghost-lint-rules');

      expect(plugin.error).to.be.true;
      expect(plugin.lintRules).not.to.exist;
    });

  });


  describe('lint rules', function() {

    [
      'escaping-lint-rules',
      'remote-lint-rules'
    ].forEach(name => {

      it(`should not expose non-local lint rules (${ name })`, function() {

        // when
        const plugins = new Plugins({
          paths: [
            __dirname + '/../fixtures/plugins/register'
          ]
        });

        // then
        const plugin = plugins.getAll().find(plugin => plugin.name === name);

        expect(plugin.error).to.be.true;
        expect(plugin.lintRules).not.to.exist;
      });

    });

  });


  describe('isLocalFile', function() {

    const base = path.resolve('/plugins/foo');

    [
      './dist/lint-rules.js',
      'dist/lint-rules.js',
      'dist/../lint-rules.js'
    ].forEach(file => {

      it(`should accept <${ file }>`, function() {

        // then
        expect(isLocalFile(base, file)).to.be.true;
      });

    });

    [
      'https://example.com/lint-rules.js',
      'http://localhost/lint-rules.js',
      'data:text/javascript,alert(1)',
      'blob:null/abc',
      'javascript:alert(1)',
      'file:///plugins/foo/lint-rules.js',
      'app-plugins://foo/lint-rules.js',
      '//example.com/lint-rules.js',
      '\\\\server\\share\\lint-rules.js',
      '/plugins/foo/lint-rules.js',
      'C:/plugins/foo/lint-rules.js',
      '../bar/lint-rules.js',
      'dist/../../bar/lint-rules.js',
      '..',
      '.',
      ''
    ].forEach(file => {

      it(`should reject <${ file }>`, function() {

        // then
        expect(isLocalFile(base, file)).to.be.false;
      });

    });

  });


  describe('#getAssetPath', function() {

    it('should transform url to plugins path', function() {

      // given
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/with-asset'
        ]
      });

      const assetUrl = 'app-plugins://plugin/assets/cat.png';
      const assetPath = 'file://' + path.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/assets/cat.png');

      // when
      const transformedUrl = plugins.getAssetPath(assetUrl);

      // then
      expect(transformedUrl).to.eql(assetPath);
    });


    it('should return null if plugins protocol does not apply', function() {

      // given
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/with-asset'
        ]
      });

      const assetUrl = 'http://localhost:8000/with-asset/assets/cat.png';

      // when
      const transformedUrl = plugins.getAssetPath(assetUrl);

      // then
      expect(transformedUrl).to.be.null;
    });


    it('should prevent directory traversal', function() {

      // given
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/with-asset'
        ]
      });

      // then
      expect(
        plugins.getAssetPath('app-plugins://plugin/../assets/../cat.png')
      ).to.eql(
        'file://' + path.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/cat.png')
      );

      expect(
        plugins.getAssetPath('app-plugins://plugin//../../../cat.png')
      ).to.eql(
        'file://' + path.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/cat.png')
      );
    });


    it('should prevent directory traversal on Windows', function() {

      // given
      const windowsPath = path.win32;
      const Plugins = proxyquire('../../lib/plugins', { path: windowsPath });

      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/with-asset'
        ]
      });

      // then
      expect(
        plugins.getAssetPath('app-plugins://plugin/../assets/../cat.png')
      ).to.eql(
        'file://' + windowsPath.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/cat.png')
      );

      expect(
        plugins.getAssetPath('app-plugins://plugin//../../../cat.png')
      ).to.eql(
        'file://' + windowsPath.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/cat.png')
      );
    });


    it('should accept and correct superfluous slash after the protocol', function() {

      // given
      const plugins = new Plugins({
        paths: [
          __dirname + '/../fixtures/plugins/with-asset'
        ]
      });

      const assetUrl = 'app-plugins:///plugin/assets/cat.png';
      const assetPath = 'file://' + path.join(__dirname, '/../fixtures/plugins/with-asset/plugins/plugin/assets/cat.png');

      // when
      const transformedUrl = plugins.getAssetPath(assetUrl);

      // then
      expect(transformedUrl).to.eql(assetPath);
    });
  });

});

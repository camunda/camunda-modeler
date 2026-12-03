/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

var coverage = process.env.COVERAGE,
    modelers = process.env.MODELERS;

if (coverage) {

  // must set NODE_ENV to coverage to activate
  // babel-plugin-istanbul (cf. babel config)
  process.env.NODE_ENV = 'coverage';
}

var path = require('path');
var os = require('os');

var platform = os.platform();
var windows = /^win/.test(platform);

var { DefinePlugin } = require('webpack');
var MonacoWebpackPlugin = require('monaco-editor-webpack-plugin');

var absoluteBasePath = path.resolve(__dirname);
var resourcePath = path.resolve(__dirname + '/resources');

// configures browsers to run test against
// any of [ 'ChromeHeadless', 'Chrome', 'Firefox', 'IE', 'PhantomJS' ]
var browsers = (process.env.TEST_BROWSERS || 'ChromeHeadless').split(/,/g);

var autocleanup = 'test/helper/autocleanup.js';

// webpack output, served so that chunks loaded at runtime (e.g. web workers)
// can be fetched; karma-webpack only serves its main bundles
var outputPath = path.join(os.tmpdir(), '_karma_webpack_' + process.pid);

var suite = 'test/suite.js';

if (modelers) {
  suite = 'test/modelers.js';
} else if (coverage) {
  suite = 'test/all.js';
}


module.exports = function(karma) {

  karma.set({

    frameworks: [
      'mocha',
      'webpack'
    ],

    files: [
      autocleanup,
      suite,
      {
        pattern: path.join(outputPath, '*.js'),
        included: false,
        served: true,
        watched: false,
        nocache: true
      },

      // plug-in scripts loaded at runtime (e.g. into the lint worker)
      {
        pattern: 'src/**/__tests__/fixtures/lint-rules/*.js',
        included: false,
        served: true,
        watched: false
      }
    ],

    preprocessors: {
      [autocleanup]: [ 'webpack' ],
      [suite]: [ 'webpack', 'env' ]
    },

    reporters: [ 'tldr' ].concat(coverage ? 'coverage' : []),

    coverageReporter: {
      reporters: [
        { type: 'lcov', subdir: modelers ? 'modelers' : 'all' }
      ]
    },

    browsers: browsers,

    browserNoActivityTimeout: 60000,
    browserDisconnectTolerance: 3,
    browserSocketTimeout: 60000,
    browserDisconnectTimeout: 60000,
    pingTimeout: 60000,

    singleRun: true,
    autoWatch: false,

    client: {
      mocha: {
        timeout: 10000
      }
    },

    webpack: {
      mode: 'none',
      output: {
        path: outputPath
      },
      module: {
        rules: [
          {
            test: require.resolve('./test/globals.js'),
            sideEffects: true
          },
          {
            test: /\.bpmnlintrc$/,
            use: 'bpmnlint-loader'
          },
          {
            test: /\.js$/,
            exclude: /node_modules/,
            use: 'babel-loader'
          },
          {
            test: /\.css$/,
            use: {
              loader: 'css-loader',
              options: {
                modules: {
                  mode: 'global',
                  exportOnlyLocals: true,
                  localIdentName: '[name]__[local]--[hash:base64:5]'
                }
              }
            }
          },
          {
            oneOf: [
              {
                test: /[/\\][A-Z][^/\\]+\.svg$/,
                use: 'react-svg-loader'
              },
              {
                test: /\.(bpmn|dmn|xml|png|svg|form|rpa)$/,
                type: 'asset/source'
              }
            ]
          }
        ]
      },
      stats: 'normal',
      cache: {
        type: 'memory'
      },
      plugins: [
        new DefinePlugin({
          'process.env.NODE_ENV': JSON.stringify('test'),
          'process.env.WINDOWS': JSON.stringify(windows),
          'process.env.RTL_SKIP_AUTO_CLEANUP': JSON.stringify('true'), // auto-cleanup is configured as beforeEach hook
          'process': { // must be present to prevent short-circuit in RTL auto-cleanup
            env: {} // mocks variables set at build time
          }
        }),
        new MonacoWebpackPlugin({
          languages: [ 'json' ] // Only bundle JSON language for RPA editor
        })
      ],
      resolve: {
        mainFields: [
          'dev:module',
          'browser',
          'module',
          'main'
        ],
        modules: [
          'node_modules',
          absoluteBasePath,
          resourcePath
        ],
        alias: {
          'react': path.dirname(require.resolve('react/package.json')),
          'react-dom': path.dirname(require.resolve('react-dom/package.json')),
          'bpmn-js/lib/Modeler': modelers ? 'bpmn-js/lib/Modeler' : 'test/mocks/bpmn-js/Modeler',
          'camunda-bpmn-js/lib/camunda-cloud/Modeler': modelers ? 'camunda-bpmn-js/lib/camunda-cloud/Modeler' : 'test/mocks/bpmn-js/Modeler',
          'camunda-bpmn-js/lib/camunda-platform/Modeler': modelers ? 'camunda-bpmn-js/lib/camunda-platform/Modeler' : 'test/mocks/bpmn-js/Modeler',
          'camunda-dmn-js$': modelers ? 'camunda-dmn-js' : 'test/mocks/dmn-js/Modeler',
          './DmnModeler': modelers ? './DmnModeler' : 'test/mocks/dmn-js/Modeler',
          './CodeMirror': 'test/mocks/code-mirror/CodeMirror',
          'sourcemapped-stacktrace': 'test/mocks/sourcemapped-stacktrace',
          './editor/FormEditor': 'test/mocks/form-js',
          '@camunda/linting': 'test/mocks/linting',
          '@camunda/linting/modeler': 'test/mocks/linting/modeler',
          '../../globals': 'test/mocks/globals'
        }
      },
      devtool: 'eval-cheap-module-source-map'
    }
  });
};

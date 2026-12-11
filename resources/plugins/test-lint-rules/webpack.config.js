/**
 * Copyright Camunda Services GmbH and/or licensed to Camunda Services GmbH
 * under one or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information regarding copyright
 * ownership.
 *
 * Camunda licenses this file to you under the MIT; you may not use this file
 * except in compliance with the MIT License.
 */

const path = require('path');

const common = {
  mode: 'development',
  output: {
    path: path.resolve(__dirname, 'dist')
  },
  module: {
    rules: [
      {
        test: /\.bpmnlintrc$/i,
        use: 'bpmnlint-loader',
      }
    ]
  },
  devtool: 'cheap-module-source-map'
};

module.exports = [
  {
    ...common,
    entry: './client/index.js',
    output: {
      ...common.output,
      filename: 'client.js'
    }
  },
  {
    ...common,

    // loaded into the lint worker, which has no DOM
    target: 'webworker',
    entry: './lint-rules/index.js',
    output: {
      ...common.output,
      filename: 'lint-rules.js'
    }
  }
];
